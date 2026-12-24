package com.online.auth.signup;

import com.online.auth.AuthService;
import com.online.auth.dto.LoginResponse;
import com.online.auth.signup.SignupDtos.SignupGrade;
import com.online.auth.signup.SignupDtos.SignupOptions;
import com.online.auth.signup.SignupDtos.SignupRequest;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.common.config.SignupProperties;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.rbac.entity.Role;
import com.online.signupform.SignupFormService;
import com.online.rbac.repository.RoleRepository;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Map;

/**
 * Public student self-registration. A new account always gets exactly the
 * STUDENT role (never anything the caller sends), is active at once, and is
 * signed in: the response is the same token + user as a login.
 */
@Service
public class SignupService {

    private final UserRepository users;
    private final GradeRepository grades;
    private final RoleRepository roles;
    private final PasswordEncoder passwordEncoder;
    private final AuthService authService;
    private final SignupProperties props;
    private final SignupFormService form;

    public SignupService(UserRepository users, GradeRepository grades, RoleRepository roles,
                         PasswordEncoder passwordEncoder, AuthService authService, SignupProperties props,
                         SignupFormService form) {
        this.users = users;
        this.grades = grades;
        this.roles = roles;
        this.passwordEncoder = passwordEncoder;
        this.authService = authService;
        this.props = props;
        this.form = form;
    }

    @Transactional(readOnly = true)
    public SignupOptions options() {
        if (!props.enabled()) return new SignupOptions(false, List.of(), List.of());
        List<SignupGrade> list = grades.findByActiveTrueOrderBySortOrderAsc().stream()
                .map(g -> new SignupGrade(g.getId(), g.getLabelAr(), g.getStage()))
                .toList();
        return new SignupOptions(true, list, form.publicFields());
    }

    @Transactional
    public LoginResponse register(SignupRequest req) {
        if (!props.enabled()) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN,
                    "التسجيل متوقف حالياً. تواصل مع فريق المنصة لإنشاء حسابك");
        }
        if (req.website() != null && !req.website().isBlank()) {
            throw new BusinessRuleException(HttpStatus.BAD_REQUEST, "تعذّر إنشاء الحساب. حاول مرة أخرى");
        }
        Grade grade = grades.findById(req.grade_id()).filter(Grade::isActive).orElse(null);
        // Grade + every teacher-configured field are checked together so the
        // student gets all problems in one answer.
        Map<String, String> pre = grade == null
                ? Map.of("grade_id", "الصف الدراسي المختار غير متاح")
                : Map.of();
        SignupFormService.Answers answers = form.validate(req.answers(), req.phone(), pre);
        if (users.existsByEmailIgnoreCase(req.email())) {
            throw new FieldValidationException(HttpStatus.CONFLICT, "email",
                    "هذا البريد مسجّل من قبل. سجّل الدخول به أو استخدم بريداً آخر");
        }
        Role student = roles.findByName("STUDENT")
                .orElseThrow(() -> new IllegalStateException("STUDENT role missing"));

        AppUser u = new AppUser();
        u.setFirstName(req.first_name());
        u.setSecondName(req.second_name());
        u.setEmail(req.email());
        u.setPasswordHash(passwordEncoder.encode(req.password()));
        u.setPhone(req.phone());
        u.setGender(req.gender());
        u.setGradeId(grade.getId());
        u.setStatus("active");
        u.setSignupSource("self");
        u.setRoles(new HashSet<>(List.of(student)));
        // saveAndFlush: a concurrent signup with the same email hits the unique
        // index here, inside this request, and maps to the Arabic 409.
        AppUser saved = users.saveAndFlush(u);
        form.store(saved, answers);
        return authService.issueSession(saved);
    }
}
