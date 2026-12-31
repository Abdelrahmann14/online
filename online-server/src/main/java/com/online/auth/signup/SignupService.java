package com.online.auth.signup;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.auth.AuthService;
import com.online.auth.signup.SignupDtos.ReturnedForm;
import com.online.auth.signup.SignupDtos.SignupGrade;
import com.online.auth.signup.SignupDtos.SignupOptions;
import com.online.auth.signup.SignupDtos.SignupRequest;
import com.online.auth.signup.SignupDtos.SignupResult;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.common.config.SignupProperties;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.rbac.entity.Role;
import com.online.rbac.repository.RoleRepository;
import com.online.signupform.SignupFormService;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import com.online.whatsapp.PhoneCodeService;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import com.online.whatsapp.PhoneCodeService.Proven;
import com.online.whatsapp.PhoneCodeService.Purpose;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Public student self-registration. A new account always gets exactly the
 * STUDENT role (never anything the caller sends).
 *
 * <p>Staff's two switches ({@link SignupSettings}) decide the way there:
 * with the WhatsApp check on, the numbers must be on WhatsApp and nothing is
 * created until the code sent to the student's number is typed; with review on,
 * the account waits as "pending" for staff's approval. With both off it is
 * active at once and the answer is a session, like a login.
 */
@Service
public class SignupService {

    /** The checked form. The password is hashed before this is kept anywhere. */
    record NewStudent(String first_name, String second_name, String email, String password_hash, String phone,
                      UUID grade_id, String gender, Map<String, Object> answers) {}

    private record Checked(Role role, Grade grade, SignupFormService.Answers answers) {}

    private final UserRepository users;
    private final GradeRepository grades;
    private final RoleRepository roles;
    private final PasswordEncoder passwordEncoder;
    private final AuthService authService;
    private final SignupProperties props;
    private final SignupFormService form;
    private final SignupSettings settings;
    private final SignupRequestService requests;
    private final PhoneCodeService codes;
    private final ObjectMapper json;
    private final TransactionTemplate tx;

    public SignupService(UserRepository users, GradeRepository grades, RoleRepository roles,
                         PasswordEncoder passwordEncoder, AuthService authService, SignupProperties props,
                         SignupFormService form, SignupSettings settings, SignupRequestService requests,
                         PhoneCodeService codes, ObjectMapper json, PlatformTransactionManager txManager) {
        this.users = users;
        this.grades = grades;
        this.roles = roles;
        this.passwordEncoder = passwordEncoder;
        this.authService = authService;
        this.props = props;
        this.form = form;
        this.settings = settings;
        this.requests = requests;
        this.codes = codes;
        this.json = json;
        this.tx = new TransactionTemplate(txManager);
    }

    @Transactional(readOnly = true)
    public SignupOptions options() {
        if (!props.enabled()) return new SignupOptions(false, List.of(), List.of(), false);
        List<SignupGrade> list = grades.findByActiveTrueOrderBySortOrderAsc().stream()
                .map(g -> new SignupGrade(g.getId(), g.getLabelAr(), g.getStage()))
                .toList();
        return new SignupOptions(true, list, form.publicFields(), settings.get().verify_whatsapp());
    }

    /** Asked as soon as a number is typed whole. Null = no word: the check is off, or can't be made now. */
    public Boolean onWhatsApp(String phone) {
        return props.enabled() && settings.get().verify_whatsapp() ? codes.onWhatsApp(phone) : null;
    }

    /** The submitted form: creates the account, or first sends the code. */
    public SignupResult register(SignupRequest req) {
        checkOpen();
        if (req.website() != null && !req.website().isBlank()) {
            throw new BusinessRuleException(HttpStatus.BAD_REQUEST, "تعذّر إنشاء الحساب. حاول مرة أخرى");
        }
        // Everything about the form is settled before WhatsApp is involved.
        Checked checked = tx.execute(s -> check(req.email(), req.first_name() + " " + req.second_name(), req.phone(), req.grade_id(), req.answers()));
        // Only answers to fields on the form are kept: anything else sent along goes no further.
        NewStudent student = new NewStudent(req.first_name(), req.second_name(), req.email(),
                passwordEncoder.encode(req.password()), req.phone(), req.grade_id(), req.gender(),
                form.asSent(checked.answers()));
        if (!settings.get().verify_whatsapp()) {
            return tx.execute(s -> create(student, null));
        }
        Map<String, String> numbers = new LinkedHashMap<>();
        numbers.put("phone", req.phone());
        checked.answers().values().forEach((f, v) -> {
            if (SignupFormService.PARENT_PHONE.equals(f.getFieldKey())) numbers.put(f.getFieldKey(), v);
        });
        codes.requireOnWhatsApp(numbers);
        return SignupResult.code(codes.start(Purpose.signup, null, req.phone(), write(student)));
    }

    /** The code was typed: the account is created from the form kept with it. */
    public SignupResult confirm(UUID verificationId, String code) {
        checkOpen();
        Proven proven = codes.verify(verificationId, Purpose.signup, null, code);
        return tx.execute(s -> {
            codes.spend(proven.id());
            return create(read(proven.form()), Instant.now());
        });
    }

    public CodeSent resend(UUID verificationId) {
        checkOpen();
        return codes.resend(verificationId, Purpose.signup, null);
    }

    public CodeSent codeState(UUID verificationId) {
        return codes.state(verificationId, Purpose.signup, null);
    }

    /** What the owner of a request staff sent back wrote in it. Not one transaction: bcrypt is slow (see AuthService). */
    public ReturnedForm returned(String email, String password) {
        AppUser u = users.findByEmailIgnoreCase(email).orElse(null);
        if (u == null || u.getPasswordHash() == null || !passwordEncoder.matches(password, u.getPasswordHash())) {
            throw new BadCredentialsException("invalid");
        }
        if (!"rejected".equals(u.getStatus())) {
            throw new BusinessRuleException("هذا الطلب ليس في انتظار تعديل منك");
        }
        Map<String, Object> answers = new LinkedHashMap<>();
        form.extraFields(u.getId()).forEach(x -> {
            if (x.value() != null) answers.put(x.field().key(), x.value());
        });
        return new ReturnedForm(requests.reason(u.getId()), u.getFirstName(), u.getSecondName(), u.getEmail(),
                u.getPhone(), u.getGender(), u.getGradeId(), answers);
    }

    private void checkOpen() {
        if (!props.enabled()) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN,
                    "التسجيل متوقف حالياً. تواصل مع فريق المنصة لإنشاء حسابك");
        }
    }

    private Checked check(String email, String name, String phone, UUID gradeId, Map<String, Object> rawAnswers) {
        Grade grade = grades.findById(gradeId).filter(Grade::isActive).orElse(null);
        // Grade + every teacher-configured field are checked together so the
        // student gets all problems in one answer.
        Map<String, String> pre = grade == null
                ? Map.of("grade_id", "الصف الدراسي المختار غير متاح")
                : Map.of();
        SignupFormService.Answers answers = form.validate(rawAnswers, pre);
        users.findByEmailIgnoreCase(email).ifPresent(u -> {
            if ("rejected".equals(u.getStatus())) return; // may ask again, see create()
            throw new FieldValidationException(HttpStatus.CONFLICT, "email", "pending".equals(u.getStatus())
                    ? "لديك طلب تسجيل بهذا البريد قيد المراجعة"
                    : "هذا البريد مسجّل من قبل. سجّل الدخول به أو استخدم بريداً آخر");
        });
        if (requests.alreadyWaiting(name, phone)) {
            throw new FieldValidationException(HttpStatus.CONFLICT, "phone",
                    "لديك طلب بهذا الاسم وهذا الرقم قيد المراجعة. انتظر الرد عليه");
        }
        Role role = roles.findByName("STUDENT")
                .orElseThrow(() -> new IllegalStateException("STUDENT role missing"));
        return new Checked(role, grade, answers);
    }

    /** In a transaction. The form is checked again: it may have waited half an hour for its code. */
    private SignupResult create(NewStudent s, Instant phoneVerifiedAt) {
        Checked checked = check(s.email(), s.first_name() + " " + s.second_name(), s.phone(), s.grade_id(), s.answers());
        // A request sent back for correction makes room for the corrected one, same email.
        String asked = requests.dropRejected(s.email());
        boolean review = settings.get().review_requests();
        AppUser u = new AppUser();
        u.setFirstName(s.first_name());
        u.setSecondName(s.second_name());
        u.setEmail(s.email());
        u.setPasswordHash(s.password_hash());
        u.setPhone(s.phone());
        u.setPhoneVerifiedAt(phoneVerifiedAt);
        u.setGender(s.gender());
        u.setGradeId(checked.grade().getId());
        u.setStatus(review ? "pending" : "active");
        u.setSignupSource("self");
        u.setRoles(new HashSet<>(List.of(checked.role())));
        // saveAndFlush: a concurrent signup with the same email hits the unique
        // index here, inside this request, and maps to the Arabic 409.
        AppUser saved = users.saveAndFlush(u);
        form.store(saved, checked.answers());
        if (review) {
            requests.open(saved.getId(), asked);
            return new SignupResult("review", null, null, saved.getId());
        }
        return new SignupResult("done", null, authService.issueSession(saved), null);
    }

    private String write(NewStudent s) {
        try {
            return json.writeValueAsString(s);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private NewStudent read(String s) {
        try {
            return json.readValue(s, NewStudent.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
