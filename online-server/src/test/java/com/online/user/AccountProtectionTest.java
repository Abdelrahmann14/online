package com.online.user;

import com.online.auth.AuthService;
import com.online.auth.security.GrantGuard;
import com.online.auth.security.PermissionService;
import com.online.catalog.grade.GradeRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.rbac.RoleService;
import com.online.rbac.entity.Permission;
import com.online.rbac.entity.Role;
import com.online.rbac.repository.PermissionRepository;
import com.online.rbac.repository.RoleRepository;
import com.online.signupform.SignupFormService;
import com.online.user.dto.UserRequests.CreateUser;
import com.online.user.dto.UserRequests.UpdateUser;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** E (+G): account protection rules. */
class AccountProtectionTest {

    private final UserRepository users = mock(UserRepository.class);
    private final RoleRepository roles = mock(RoleRepository.class);
    private final PermissionRepository permissions = mock(PermissionRepository.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final GrantGuard guard = new GrantGuard();
    private UserService service;
    private RoleService roleService;

    private final Role superAdmin = role(GrantGuard.SUPER_ADMIN, "read:users", "update:users", "delete:users");
    private final Role admin = role("ADMIN", "read:users", "update:users", "activate:users", "delete:users",
            "associate:users:roles");
    private final Role student = role("STUDENT");

    @BeforeEach
    void setUp() {
        service = new UserService(users, roles, permissions, mock(GradeRepository.class), mock(PasswordEncoder.class),
                mock(PermissionService.class), mock(SignupFormService.class), guard, mock(AuthService.class), jdbc);
        roleService = new RoleService(roles, permissions, mock(PermissionService.class), guard);
        when(users.save(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));
        when(users.saveAndFlush(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void nobodyDeactivatesTheirOwnAccountOrRemovesTheirOwnRole() {
        AppUser me = user(admin);
        signIn(me, "ROLE_ADMIN", "PERM_read:users", "PERM_update:users", "PERM_activate:users",
                "PERM_delete:users", "PERM_associate:users:roles");
        assertForbidden(() -> service.changeStatus(me.getId(), "inactive"), "لا يمكنك إيقاف حسابك");
        when(roles.findById(student.getId())).thenReturn(Optional.of(student));
        assertForbidden(() -> service.assignRoles(me.getId(), List.of(student.getId())), "لا يمكنك إزالة دورك");
    }

    @Test
    void twoAdminsCannotRemoveEachOther() {
        AppUser me = user(admin);
        AppUser otherAdmin = user(admin);
        signIn(me, "ROLE_ADMIN", "PERM_read:users", "PERM_update:users", "PERM_activate:users",
                "PERM_delete:users", "PERM_associate:users:roles");
        assertForbidden(() -> service.changeStatus(otherAdmin.getId(), "inactive"), "نفس دورك");
        assertForbidden(() -> service.delete(otherAdmin.getId(), me.getId()), "نفس دورك");
        assertForbidden(() -> service.setPassword(otherAdmin.getId(), "secret123"), "نفس دورك");
        assertForbidden(() -> service.update(otherAdmin.getId(), named("other@example.com")), "نفس دورك");
        assertThatCode(() -> service.update(otherAdmin.getId(), named(otherAdmin.getEmail()))).doesNotThrowAnyException();
        assertThatCode(() -> service.update(me.getId(), named("mine@example.com"))).doesNotThrowAnyException();
        when(roles.findById(student.getId())).thenReturn(Optional.of(student));
        assertForbidden(() -> service.assignRoles(otherAdmin.getId(), List.of(student.getId())), "نفس دورك");
        verify(users, never()).delete(any());
        // A student is not a peer.
        AppUser plain = user(student);
        assertThatCode(() -> service.changeStatus(plain.getId(), "inactive")).doesNotThrowAnyException();
    }

    @Test
    void aSuperAdminMayRemoveAnAdminButNotTheLastActiveSuperAdmin() {
        AppUser me = user(superAdmin);
        AppUser otherAdmin = user(admin);
        AppUser otherSuper = user(superAdmin);
        signIn(me, "ROLE_SUPER_ADMIN");
        assertThatCode(() -> service.changeStatus(otherAdmin.getId(), "inactive")).doesNotThrowAnyException();

        when(users.countActiveByRoleName(GrantGuard.SUPER_ADMIN)).thenReturn(1L);
        assertThatThrownBy(() -> service.changeStatus(otherSuper.getId(), "inactive"))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("آخر مدير عام");
        when(roles.findById(student.getId())).thenReturn(Optional.of(student));
        assertThatThrownBy(() -> service.assignRoles(otherSuper.getId(), List.of(student.getId())))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("آخر مدير عام");

        when(users.countActiveByRoleName(GrantGuard.SUPER_ADMIN)).thenReturn(2L);
        assertThatCode(() -> service.changeStatus(otherSuper.getId(), "inactive")).doesNotThrowAnyException();
    }

    @Test
    void theSuperAdminRoleCannotLosePermissions() {
        signIn(user(superAdmin), "ROLE_SUPER_ADMIN");
        when(roles.findWithPermissionsById(superAdmin.getId())).thenReturn(Optional.of(superAdmin));
        assertForbidden(() -> roleService.setPermissions(superAdmin.getId(), List.of()), "المدير العام");
    }

    @Test
    void reducingOrDeletingARoleNeedsEveryOneOfItsPermissions() {
        Role custom = role("مصحح", "read:users", "delete:courses");
        when(roles.findWithPermissionsById(custom.getId())).thenReturn(Optional.of(custom));
        signIn(user(admin), "ROLE_ADMIN", "PERM_read:users", "PERM_associate:roles:permissions", "PERM_delete:roles");
        assertForbidden(() -> roleService.setPermissions(custom.getId(), List.of()), "ليست لديك");
        assertForbidden(() -> roleService.delete(custom.getId()), "ليست لديك");

        signIn(user(admin), "ROLE_ADMIN", "PERM_read:users", "PERM_delete:courses", "PERM_delete:roles");
        assertThatCode(() -> roleService.delete(custom.getId())).doesNotThrowAnyException();
    }

    @Test
    void creatingAStaffAccountNeedsTheRoleAssignmentPermission() {
        signIn(user(admin), "ROLE_ADMIN", "PERM_create:users", "PERM_read:users", "PERM_update:users");
        when(roles.findById(admin.getId())).thenReturn(Optional.of(admin));
        CreateUser req = new CreateUser("أحمد", "محمد", "new@example.com", "secret123", null, null, null,
                List.of(admin.getId()), null);
        assertForbidden(() -> service.create(req), "منح الأدوار");
    }

    @Test
    void aMemberWhoBoughtOrRedeemedIsNotHardDeleted() {
        AppUser me = user(superAdmin);
        AppUser buyer = user(student);
        signIn(me, "ROLE_SUPER_ADMIN");
        when(jdbc.queryForObject(anyString(), any(SqlParameterSource.class), eq(Boolean.class))).thenReturn(true);
        assertThatThrownBy(() -> service.delete(buyer.getId(), me.getId()))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("أوقف الحساب");
        verify(users, never()).delete(any());

        when(jdbc.queryForObject(anyString(), any(SqlParameterSource.class), eq(Boolean.class))).thenReturn(false);
        service.delete(buyer.getId(), me.getId());
        verify(users).delete(buyer);
    }

    /** The members list does not show requests, so "already registered" alone would leave staff looking for it. */
    @Test
    void anEmailOfASignupRequestIsCalledThat() {
        signIn(user(superAdmin), "ROLE_SUPER_ADMIN");
        AppUser waiting = user(student);
        CreateUser req = new CreateUser(" أحمد  علي ", "محمد", "new@example.com", "secret123", null, null, null, null, null);
        assertThat(req.first_name()).isEqualTo("أحمد علي");
        when(users.findByEmailIgnoreCase("new@example.com")).thenReturn(Optional.of(waiting));
        assertThatThrownBy(() -> service.create(req)).hasMessageContaining("مسجّل من قبل");
        waiting.setStatus("rejected");
        assertThatThrownBy(() -> service.create(req)).hasMessageContaining("طلب تسجيل");
    }

    /* ── helpers ── */

    private void assertForbidden(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String text) {
        assertThatThrownBy(call).isInstanceOf(BusinessRuleException.class).hasMessageContaining(text)
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
    }

    private static UpdateUser named(String email) {
        return new UpdateUser("أحمد", "محمد", email, null, null, null, null);
    }

    private AppUser user(Role... rs) {
        AppUser u = new AppUser();
        u.setId(UUID.randomUUID());
        u.setStatus("active");
        u.setEmail(u.getId() + "@example.com");
        u.getRoles().addAll(Arrays.asList(rs));
        when(users.findWithAuthoritiesById(u.getId())).thenReturn(Optional.of(u));
        return u;
    }

    private static void signIn(AppUser u, String... authorities) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                u.getId().toString(), null, Arrays.stream(authorities).map(SimpleGrantedAuthority::new).toList()));
    }

    private static Role role(String name, String... perms) {
        Role r = new Role();
        r.setName(name);
        for (String p : perms) {
            Permission permission = new Permission();
            permission.setCode(p);
            r.getPermissions().add(permission);
        }
        return r;
    }
}
