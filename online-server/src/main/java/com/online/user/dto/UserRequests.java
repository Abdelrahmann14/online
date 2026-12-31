package com.online.user.dto;

import com.online.auth.security.MaxPasswordBytes;
import com.online.auth.signup.SignupDtos;
import com.online.common.util.PhoneNumbers;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class UserRequests {
    private UserRequests() {}

    public record CreateUser(
            @NotBlank(message = "الاسم الأول مطلوب") @Size(max = 120, message = "الاسم طويل جداً (120 حرفاً كحد أقصى)") String first_name,
            @NotBlank(message = "الاسم الثاني مطلوب") @Size(max = 120, message = "الاسم طويل جداً (120 حرفاً كحد أقصى)") String second_name,
            @NotBlank(message = "البريد مطلوب") @Email(message = "بريد إلكتروني غير صالح") String email,
            @NotBlank(message = "كلمة المرور مطلوبة") @Size(min = 6, message = "كلمة المرور 6 أحرف على الأقل")
            @MaxPasswordBytes String password,
            /* Same rule as signup (SignupDtos): normalised, then an Egyptian mobile. */
            @Pattern(regexp = PhoneNumbers.MOBILE, message = "رقم الموبايل غير صحيح (11 رقماً يبدأ بـ 01)") String phone,
            @Pattern(regexp = "male|female", message = "النوع غير صالح") String gender,
            UUID grade_id,
            List<UUID> role_ids,
            /* Signup-form answers {field_key: value}; null = leave as is. */
            Map<String, Object> answers
    ) {
        public CreateUser {
            first_name = SignupDtos.clean(first_name);
            second_name = SignupDtos.clean(second_name);
            email = email == null ? null : email.trim().toLowerCase();
            phone = PhoneNumbers.normalize(phone);
        }
    }

    public record UpdateUser(
            @NotBlank(message = "الاسم الأول مطلوب") @Size(max = 120, message = "الاسم طويل جداً (120 حرفاً كحد أقصى)") String first_name,
            @NotBlank(message = "الاسم الثاني مطلوب") @Size(max = 120, message = "الاسم طويل جداً (120 حرفاً كحد أقصى)") String second_name,
            @NotBlank(message = "البريد مطلوب") @Email(message = "بريد إلكتروني غير صالح") String email,
            /* Same rule as signup (SignupDtos): normalised, then an Egyptian mobile. */
            @Pattern(regexp = PhoneNumbers.MOBILE, message = "رقم الموبايل غير صحيح (11 رقماً يبدأ بـ 01)") String phone,
            @Pattern(regexp = "male|female", message = "النوع غير صالح") String gender,
            UUID grade_id,
            /* Signup-form answers {field_key: value}; null = leave as is. */
            Map<String, Object> answers
    ) {
        public UpdateUser {
            first_name = SignupDtos.clean(first_name);
            second_name = SignupDtos.clean(second_name);
            email = email == null ? null : email.trim().toLowerCase();
            phone = PhoneNumbers.normalize(phone);
        }
    }

    public record ChangeStatus(
            @NotBlank(message = "الحالة مطلوبة") @Pattern(regexp = "active|inactive", message = "الحالة غير صالحة") String status
    ) {}

    /* A list is required: a request without one must not read as "take everything away". */
    public record AssignRoles(@NotNull(message = "الأدوار مطلوبة") List<UUID> role_ids) {}

    public record AssignPermissions(@NotNull(message = "الصلاحيات مطلوبة") List<UUID> permission_ids) {}

    public record SetPassword(
            @NotBlank(message = "كلمة المرور مطلوبة") @Size(min = 6, message = "كلمة المرور 6 أحرف على الأقل")
            @MaxPasswordBytes String password
    ) {}

    public record UpdateProfile(
            @NotBlank(message = "الاسم الأول مطلوب") @Size(max = 120, message = "الاسم طويل جداً (120 حرفاً كحد أقصى)") String first_name,
            @NotBlank(message = "الاسم الثاني مطلوب") @Size(max = 120, message = "الاسم طويل جداً (120 حرفاً كحد أقصى)") String second_name,
            /* Same rule as signup (SignupDtos): normalised, then an Egyptian mobile. */
            @Pattern(regexp = PhoneNumbers.MOBILE, message = "رقم الموبايل غير صحيح (11 رقماً يبدأ بـ 01)") String phone,
            @Pattern(regexp = "male|female", message = "النوع غير صالح") String gender,
            UUID grade_id,
            /* Signup-form answers {field_key: value}; null = leave as is. */
            Map<String, Object> answers
    ) {
        public UpdateProfile {
            first_name = SignupDtos.clean(first_name);
            second_name = SignupDtos.clean(second_name);
            phone = PhoneNumbers.normalize(phone);
        }
    }

    /** All a student may change about themselves here; their mobile goes through
     *  {@link ChangePhone} and the rest is staff's to change. */
    public record StudentProfile(
            @NotNull(message = "اختر صفك الدراسي") UUID grade_id,
            /* null = leave as is. */
            String school
    ) {}

    /** The number is what gets a forgotten password back, so moving it asks for the password. */
    public record ChangePhone(
            @NotBlank(message = "كلمة المرور الحالية مطلوبة") String current_password,
            @NotBlank(message = "رقم الموبايل مطلوب")
            @Pattern(regexp = PhoneNumbers.MOBILE, message = "رقم الموبايل غير صحيح (11 رقماً يبدأ بـ 01)") String phone
    ) {
        public ChangePhone {
            phone = PhoneNumbers.normalize(phone);
        }
    }

    public record ChangePassword(
            @NotBlank(message = "كلمة المرور الحالية مطلوبة") String current_password,
            @NotBlank(message = "كلمة المرور الجديدة مطلوبة") @Size(min = 6, message = "كلمة المرور 6 أحرف على الأقل")
            @MaxPasswordBytes String new_password
    ) {}
}
