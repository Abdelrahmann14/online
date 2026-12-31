package com.online.auth.signup;

import com.online.auth.dto.LoginResponse;
import com.online.auth.security.MaxPasswordBytes;
import com.online.common.util.PhoneNumbers;
import com.online.signupform.SignupFieldDtos.FieldView;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class SignupDtos {
    private SignupDtos() {}

    /** One Arabic name: letters only (no diacritics, tatweel, digits or Latin), 2+ letters. */
    public static final String ARABIC_WORD = "[\u0621-\u063A\u0641-\u064A]{2,}";
    /** Gmail username: 6-30 of a-z 0-9 and inner single dots, a letter and at least two digits. */
    public static final String GMAIL =
            "(?=[^@]*[a-z])(?=(?:[^0-9@]*[0-9]){2})(?!.*[.][.])[a-z0-9][a-z0-9.]{4,28}[a-z0-9]@gmail[.]com";

    /**
     * Public signup form. The core account fields below are fixed and always
     * required; everything else the teacher configured arrives in
     * {@code answers} keyed by field key and is validated by SignupFormService.
     * The compact constructor normalises input BEFORE bean validation runs, so
     * "٠١٠ 1234-5678" or "+20 10..." validate as 010...
     */
    public record SignupRequest(
            /* The form takes one full name (3 to 5 Arabic names) and sends the
               first name here and the rest in second_name. */
            @NotBlank(message = "الاسم مطلوب")
            @Size(max = 120, message = "الاسم طويل جداً")
            @Pattern(regexp = ARABIC_WORD, message = "اكتب الاسم بالحروف العربية فقط") String first_name,
            @NotBlank(message = "اكتب اسمك ثلاثياً على الأقل")
            @Size(max = 120, message = "الاسم طويل جداً")
            @Pattern(regexp = ARABIC_WORD + "( " + ARABIC_WORD + "){1,3}",
                    message = "اكتب اسمك من 3 إلى 5 أسماء بالحروف العربية فقط") String second_name,
            @NotBlank(message = "البريد الإلكتروني مطلوب")
            @Pattern(regexp = GMAIL, message = "البريد حروف إنجليزية وفيه رقمان على الأقل، وينتهي بـ @gmail.com") String email,
            @NotBlank(message = "كلمة المرور مطلوبة")
            @Size(min = 6, max = 72, message = "كلمة المرور بين 6 و72 حرفاً")
            @MaxPasswordBytes String password,
            @NotBlank(message = "رقم الموبايل مطلوب")
            @Pattern(regexp = PhoneNumbers.MOBILE, message = "رقم الموبايل غير صحيح (11 رقماً يبدأ بـ 01)") String phone,
            @NotNull(message = "اختر صفك الدراسي") UUID grade_id,
            @NotBlank(message = "اختر النوع")
            @Pattern(regexp = "male|female", message = "النوع غير صالح") String gender,
            /* Teacher-configured fields: {field_key: value}. */
            Map<String, Object> answers,
            /* Honeypot: hidden from people, filled by naive bots. Must stay empty. */
            String website
    ) {
        public SignupRequest {
            first_name = clean(first_name);
            second_name = clean(second_name);
            email = email == null ? null : email.trim().toLowerCase();
            phone = PhoneNumbers.normalize(phone);
            gender = clean(gender);
            answers = answers == null ? Map.of() : answers;
        }
    }

    public record SignupGrade(UUID id, String label, String stage) {}

    /** What the public form needs before the user types anything.
     *  {@code verify_whatsapp}: numbers must be on WhatsApp and a code follows. */
    public record SignupOptions(boolean enabled, List<SignupGrade> grades, List<FieldView> fields,
                                boolean verify_whatsapp) {}

    public record NumberBody(
            @NotBlank(message = "رقم الموبايل مطلوب")
            @Pattern(regexp = PhoneNumbers.MOBILE, message = "رقم الموبايل غير صحيح (11 رقماً يبدأ بـ 01)") String phone) {
        public NumberBody {
            phone = PhoneNumbers.normalize(phone);
        }
    }

    /** Whether a number is on WhatsApp; null = no word about it now. */
    public record NumberAnswer(Boolean on_whatsapp) {}

    /**
     * How far a signup got. {@code step}: "code" = type the code just sent
     * ({@code code} is set), "review" = the account waits for staff
     * ({@code request_id}: to ask later where it stands),
     * "done" = signed in ({@code session}, same shape as a login).
     */
    public record SignupResult(String step, CodeSent code, LoginResponse session, UUID request_id) {
        static SignupResult code(CodeSent sent) {
            return new SignupResult("code", sent, null, null);
        }
    }

    /** pending | returned | approved | gone. {@code reason}: what to correct, when returned. */
    public record RequestState(String state, String reason) {}

    /** A request staff sent back, as its owner wrote it, to correct and send again.
     *  {@code reason}: what staff asked for. {@code answers}: {field_key: value}. */
    public record ReturnedForm(String reason, String first_name, String second_name, String email, String phone,
                               String gender, UUID grade_id, Map<String, Object> answers) {}

    public record CodeBody(
            @NotBlank(message = "اكتب الكود المكوّن من 6 أرقام")
            @Pattern(regexp = "[0-9]{6}", message = "الكود 6 أرقام") String code) {
        public CodeBody {
            code = code == null ? null : PhoneNumbers.asciiDigits(code).replaceAll("\\s", "");
        }
    }

    /** Collapse whitespace; blank becomes null. */
    public static String clean(String s) {
        if (s == null) return null;
        String t = s.trim().replaceAll("\\s+", " ");
        return t.isEmpty() ? null : t;
    }
}
