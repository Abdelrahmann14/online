package com.online.user;

import com.online.auth.AuthService;
import com.online.auth.dto.LoginResponse;
import com.online.auth.security.GrantGuard;
import com.online.auth.security.PermissionService;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.DuplicateResourceException;
import com.online.common.exception.FieldValidationException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.rbac.entity.Permission;
import com.online.rbac.entity.Role;
import com.online.rbac.repository.PermissionRepository;
import com.online.rbac.repository.RoleRepository;
import com.online.signupform.SignupFormService;
import com.online.user.dto.UserDetail;
import com.online.user.dto.UserRequests.ChangePassword;
import com.online.user.dto.UserRequests.CreateUser;
import com.online.user.dto.UserRequests.StudentProfile;
import com.online.user.dto.UserRequests.UpdateProfile;
import com.online.user.dto.UserRequests.UpdateUser;
import com.online.user.dto.UserSummary;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class UserService {

    private final UserRepository users;
    private final RoleRepository roles;
    private final PermissionRepository permissions;
    private final GradeRepository grades;
    private final PasswordEncoder passwordEncoder;
    private final PermissionService permissionCache;
    private final SignupFormService signupForm;
    private final GrantGuard guard;
    private final AuthService authService;
    private final NamedParameterJdbcTemplate jdbc;

    public UserService(UserRepository users, RoleRepository roles, PermissionRepository permissions,
                       GradeRepository grades, PasswordEncoder passwordEncoder, PermissionService permissionCache,
                       SignupFormService signupForm, GrantGuard guard, AuthService authService,
                       NamedParameterJdbcTemplate jdbc) {
        this.users = users;
        this.roles = roles;
        this.permissions = permissions;
        this.grades = grades;
        this.passwordEncoder = passwordEncoder;
        this.permissionCache = permissionCache;
        this.signupForm = signupForm;
        this.guard = guard;
        this.authService = authService;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Page<UserSummary> search(UserFilter f, Pageable pageable) {
        Page<UUID> ids = users.searchIds(f.q(), f.status(), f.source(), f.gradeId(), f.gender(), f.role(),
                f.from(), f.to(), pageable);
        if (ids.isEmpty()) {
            return new PageImpl<>(List.of(), pageable, ids.getTotalElements());
        }
        Map<UUID, String> gradeLabels = gradeLabelMap();
        Map<UUID, AppUser> byId = users.findAllWithRolesByIdIn(ids.getContent()).stream()
                .collect(Collectors.toMap(AppUser::getId, Function.identity()));
        List<UserSummary> content = ids.getContent().stream()
                .map(byId::get)
                .filter(u -> u != null)
                .map(u -> toSummary(u, gradeLabels))
                .toList();
        return new PageImpl<>(content, pageable, ids.getTotalElements());
    }

    @Transactional(readOnly = true)
    public UserDetail get(UUID id) {
        return toDetail(load(id), gradeLabelMap());
    }

    @Transactional
    public UserDetail create(CreateUser req) {
        requireFreeEmail(req.email());
        AppUser u = new AppUser();
        u.setFirstName(req.first_name());
        u.setSecondName(req.second_name());
        u.setEmail(req.email().trim().toLowerCase());
        u.setPasswordHash(passwordEncoder.encode(req.password()));
        u.setPhone(req.phone());
        u.setGender(req.gender());
        u.setGradeId(req.grade_id());
        u.setStatus("active");
        Set<Role> requested = resolveRoles(req.role_ids());
        // Creating a staff account is a role assignment: same permission as
        // PUT /users/{id}/roles.
        if (requested.stream().anyMatch(r -> !GrantGuard.STUDENT.equals(r.getName()))
                && !guard.callerHas("associate:users:roles")) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "ليس لديك صلاحية منح الأدوار");
        }
        guard.checkCanGrantRoles(requested);
        if (requested.isEmpty()) {
            roles.findByName("STUDENT").ifPresent(requested::add);
        }
        u.setRoles(requested);
        AppUser saved = users.saveAndFlush(u);
        signupForm.updateAnswers(saved, req.answers());
        return toDetail(saved, gradeLabelMap());
    }

    @Transactional
    public UserDetail update(UUID id, UpdateUser req) {
        AppUser u = load(id);
        guard.checkCanManage(u);
        if (!u.getEmail().equalsIgnoreCase(req.email())) {
            guard.checkNotPeer(u); // the old email stops signing in: as good as locking the colleague out
            requireFreeEmail(req.email());
        }
        u.setFirstName(req.first_name());
        u.setSecondName(req.second_name());
        u.setEmail(req.email().trim().toLowerCase());
        setPhone(u, req.phone());
        u.setGender(req.gender());
        u.setGradeId(req.grade_id());
        AppUser saved = users.save(u);
        signupForm.updateAnswers(saved, req.answers());
        return toDetail(saved, gradeLabelMap());
    }

    @Transactional
    public UserDetail changeStatus(UUID id, String status) {
        AppUser u = load(id);
        guard.checkCanManage(u);
        if (isRequest(u)) {
            throw new BusinessRuleException("هذا الحساب طلب تسجيل. راجعه من صفحة طلبات التسجيل");
        }
        if (!"active".equals(status)) {
            if (id.equals(guard.callerUuid())) {
                throw new BusinessRuleException(HttpStatus.FORBIDDEN, "لا يمكنك إيقاف حسابك");
            }
            guard.checkNotPeer(u);
            requireAnotherActiveSuperAdmin(u);
        }
        u.setStatus(status);
        UserDetail dto = toDetail(users.save(u), gradeLabelMap());
        permissionCache.evict(id); // a suspension locks the member out right away
        return dto;
    }

    /**
     * Hard delete, only for accounts with nothing to lose: a member who bought
     * lectures (any enrollment) or redeemed a code is refused (409); the admin
     * deactivates them instead, which keeps their history and the codes' audit.
     */
    @Transactional
    public void delete(UUID id, UUID actorId) {
        AppUser u = load(id);
        if (id.equals(actorId)) {
            throw new BusinessRuleException("لا يمكنك حذف حسابك");
        }
        if (u.getRoles().stream().anyMatch(r -> "SUPER_ADMIN".equals(r.getName()))) {
            throw new BusinessRuleException("لا يمكن حذف حساب المدير العام");
        }
        guard.checkCanManage(u);
        guard.checkNotPeer(u);
        // A code being used by them right now either finishes first and is seen here, or waits and finds no account.
        jdbc.queryForList("select id from app_user where id = :u for update", new MapSqlParameterSource("u", id));
        if (hasPaidHistory(id)) {
            throw new BusinessRuleException(HttpStatus.CONFLICT,
                    "لا يمكن حذف طالب له محاضرات أو استخدم أكوادًا. أوقف الحساب بدلًا من حذفه للاحتفاظ بسجله");
        }
        users.delete(u);
        permissionCache.evict(id);
    }

    @Transactional
    public UserDetail assignRoles(UUID id, List<UUID> roleIds) {
        AppUser u = load(id);
        guard.checkCanManage(u);
        Set<Role> next = resolveRoles(roleIds);
        Set<UUID> nextIds = next.stream().map(Role::getId).collect(Collectors.toSet());
        List<Role> removed = u.getRoles().stream().filter(r -> !nextIds.contains(r.getId())).toList();
        if (!removed.isEmpty()) {
            if (id.equals(guard.callerUuid())
                    && removed.stream().anyMatch(r -> !GrantGuard.STUDENT.equals(r.getName()))) {
                throw new BusinessRuleException(HttpStatus.FORBIDDEN, "لا يمكنك إزالة دورك من حسابك");
            }
            guard.checkNotPeer(u);
            if (removed.stream().anyMatch(r -> GrantGuard.SUPER_ADMIN.equals(r.getName()))) {
                requireAnotherActiveSuperAdmin(u);
            }
        }
        Set<UUID> current = u.getRoles().stream().map(Role::getId).collect(Collectors.toSet());
        // Only newly added roles are checked; keeping or removing existing ones is fine.
        guard.checkCanGrantRoles(next.stream().filter(r -> !current.contains(r.getId())).toList());
        u.setRoles(next);
        UserDetail dto = toDetail(users.save(u), gradeLabelMap());
        permissionCache.evict(id);
        return dto;
    }

    @Transactional
    public UserDetail assignPermissions(UUID id, List<UUID> permissionIds) {
        AppUser u = load(id);
        guard.checkCanManage(u);
        Set<Permission> resolved = new HashSet<>();
        if (permissionIds != null) {
            for (UUID pid : permissionIds) {
                resolved.add(permissions.findById(pid)
                        .orElseThrow(() -> new ResourceNotFoundException("صلاحية غير موجودة")));
            }
        }
        Set<UUID> current = u.getDirectPermissions().stream().map(Permission::getId).collect(Collectors.toSet());
        Set<UUID> nextPerms = resolved.stream().map(Permission::getId).collect(Collectors.toSet());
        if (!nextPerms.containsAll(current)) guard.checkNotPeer(u); // stripping a peer's permissions
        guard.checkCanGrantPermissions(resolved.stream().filter(p -> !current.contains(p.getId())).toList());
        u.setDirectPermissions(resolved);
        UserDetail dto = toDetail(users.save(u), gradeLabelMap());
        permissionCache.evict(id);
        return dto;
    }

    /** Staff reset. Every device signed in to the account is signed out (a
     *  reset usually means the password leaked). */
    @Transactional
    public void setPassword(UUID id, String password) {
        AppUser u = load(id);
        guard.checkCanManage(u);
        guard.checkNotPeer(u); // a reset is a sign-in as the target
        u.setPasswordHash(passwordEncoder.encode(password));
        u.setSessionsValidAfter(Instant.now());
        users.save(u);
        permissionCache.evict(id); // the next request with an old token already fails
    }

    // ── self-service (profile) ────────────────────────────────────────────────

    /** Staff on their own account. A student has {@link #updateOwnStudentProfile}. */
    @Transactional
    public UserDetail updateProfile(UUID id, UpdateProfile req) {
        AppUser u = load(id);
        if (isStudentOnly(u)) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN,
                    "لا يمكنك تعديل هذه البيانات. تواصل مع فريق المنصة لتغييرها");
        }
        validateProfile(u, req);
        u.setFirstName(req.first_name());
        u.setSecondName(req.second_name());
        setPhone(u, req.phone());
        u.setGender(req.gender());
        u.setGradeId(req.grade_id());
        AppUser saved = users.save(u);
        signupForm.updateAnswers(saved, req.answers());
        return toDetail(saved, gradeLabelMap());
    }

    /**
     * What a student may change once the account is ready: the grade and the
     * school (the mobile and the password have their own steps). Everything
     * else, the parent's number included, only staff change.
     */
    @Transactional
    public UserDetail updateOwnStudentProfile(UUID id, StudentProfile req) {
        AppUser u = load(id);
        if (!req.grade_id().equals(u.getGradeId())
                && grades.findById(req.grade_id()).filter(Grade::isActive).isEmpty()) {
            throw new FieldValidationException(HttpStatus.BAD_REQUEST, "grade_id", "الصف الدراسي المختار غير متاح");
        }
        u.setGradeId(req.grade_id());
        AppUser saved = users.save(u);
        if (req.school() != null) {
            signupForm.updateAnswers(saved, Map.of(SignupFormService.SCHOOL, req.school()));
        }
        return toDetail(saved, gradeLabelMap());
    }

    /**
     * Signs out every other device and returns a fresh session for this one
     * (its token predates the change, so it would be refused from now on).
     */
    @Transactional
    public LoginResponse changeOwnPassword(UUID id, ChangePassword req) {
        AppUser u = load(id);
        if (u.getPasswordHash() == null || !passwordEncoder.matches(req.current_password(), u.getPasswordHash())) {
            throw new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, "current_password", "كلمة المرور الحالية غير صحيحة");
        }
        u.setPasswordHash(passwordEncoder.encode(req.new_password()));
        u.setSessionsValidAfter(Instant.now());
        AppUser saved = users.save(u);
        permissionCache.evict(id);
        // Issued after the bump, so its iat (whole seconds) is never before it.
        return authService.issueSession(saved);
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    /** Staff are told when the email belongs to a signup request: the members list does not show it. */
    private void requireFreeEmail(String email) {
        users.findByEmailIgnoreCase(email).ifPresent(u -> {
            throw new DuplicateResourceException(isRequest(u)
                    ? "لهذا البريد طلب تسجيل. راجعه من صفحة طلبات التسجيل" : "هذا البريد مسجّل من قبل");
        });
    }

    /** Signed up and not accepted by staff (yet). */
    private static boolean isRequest(AppUser u) {
        return "pending".equals(u.getStatus()) || "rejected".equals(u.getStatus());
    }

    /** The last active SUPER_ADMIN can never be deactivated or lose the role. */
    private void requireAnotherActiveSuperAdmin(AppUser target) {
        if (!GrantGuard.isSuperAdmin(target)) return;
        // One at a time: two of them suspending each other at once would each still count the other.
        jdbc.queryForList("select pg_advisory_xact_lock(hashtext('last-super-admin'))", Map.of());
        if ("active".equals(target.getStatus())
                && users.countActiveByRoleName(GrantGuard.SUPER_ADMIN) <= 1) {
            throw new BusinessRuleException(HttpStatus.CONFLICT,
                    "هذا آخر مدير عام نشط في النظام. لا يمكن إيقافه أو إزالة دوره");
        }
    }

    /** Any enrollment (bought, gifted or granted lecture) or any redeemed code. */
    private boolean hasPaidHistory(UUID userId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists (select 1 from enrollment where user_id = :u)
                    or exists (select 1 from voucher where redeemed_by = :u)""",
                new MapSqlParameterSource("u", userId), Boolean.class));
    }

    /** No staff role and no permission of their own (the web app's «isAdmin», reversed). */
    private static boolean isStudentOnly(AppUser u) {
        return u.getDirectPermissions().isEmpty()
                && u.getRoles().stream().allMatch(r -> GrantGuard.STUDENT.equals(r.getName()));
    }

    /** A number typed by hand has not answered a code. */
    private static void setPhone(AppUser u, String phone) {
        if (!java.util.Objects.equals(u.getPhone(), phone)) u.setPhoneVerifiedAt(null);
        u.setPhone(phone);
    }

    private AppUser load(UUID id) {
        return users.findWithAuthoritiesById(id)
                .orElseThrow(() -> new ResourceNotFoundException("العضو غير موجود"));
    }

    private Set<Role> resolveRoles(List<UUID> roleIds) {
        Set<Role> result = new HashSet<>();
        if (roleIds != null) {
            for (UUID rid : roleIds) {
                result.add(roles.findById(rid)
                        .orElseThrow(() -> new ResourceNotFoundException("الدور غير موجود")));
            }
        }
        return result;
    }

    /**
     * Self-service edits follow the signup rules: grade must be an active grade
     * (keeping the current one is always fine) and phone must be a valid mobile
     * (checked on the DTO). A value that was set can't be cleared.
     */
    private void validateProfile(AppUser u, UpdateProfile req) {
        Map<String, String> errors = new java.util.LinkedHashMap<>();
        if (req.phone() == null && u.getPhone() != null) {
            errors.put("phone", "رقم الموبايل مطلوب");
        }
        UUID gradeId = req.grade_id();
        if (gradeId == null) {
            if (u.getGradeId() != null) errors.put("grade_id", "اختر صفك الدراسي");
        } else if (!gradeId.equals(u.getGradeId())
                && grades.findById(gradeId).filter(Grade::isActive).isEmpty()) {
            errors.put("grade_id", "الصف الدراسي المختار غير متاح");
        }
        if (!errors.isEmpty()) throw new FieldValidationException(HttpStatus.BAD_REQUEST, errors);
    }

    private Map<UUID, String> gradeLabelMap() {
        return grades.findAll().stream().collect(Collectors.toMap(Grade::getId, Grade::getLabelAr));
    }

    private UserSummary toSummary(AppUser u, Map<UUID, String> gradeLabels) {
        return new UserSummary(u.getId(), u.getFirstName(), u.getSecondName(), u.getEmail(),
                u.getPhone(), u.getGradeId(), gradeLabels.get(u.getGradeId()), u.getStatus(),
                roleNames(u), u.getSignupSource(), u.getCreatedAt(), u.getUserNo());
    }

    private UserDetail toDetail(AppUser u, Map<UUID, String> gradeLabels) {
        List<String> directPerms = u.getDirectPermissions().stream()
                .map(Permission::getCode).sorted().toList();
        return new UserDetail(u.getId(), u.getFirstName(), u.getSecondName(), u.getEmail(),
                u.getPhone(), u.getGender(),
                u.getGradeId(), gradeLabels.get(u.getGradeId()), u.getStatus(),
                roleNames(u), directPerms, u.getCreatedAt(), u.getSignupSource(),
                signupForm.extraFields(u.getId()),
                u.getAvatarUpdatedAt() == null ? null : u.getAvatarUpdatedAt().toEpochMilli(),
                u.getPhoneVerifiedAt() != null);
    }

    private List<String> roleNames(AppUser u) {
        return u.getRoles().stream().map(Role::getName)
                .collect(Collectors.toCollection(LinkedHashSet::new)).stream().sorted().toList();
    }
}
