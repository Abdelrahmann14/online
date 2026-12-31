package com.online.auth.reset;

import com.online.auth.dto.LoginResponse;
import com.online.auth.security.MaxPasswordBytes;
import com.online.common.util.PhoneNumbers;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class PasswordResetDtos {
    private PasswordResetDtos() {}

    /** The account, by both its email and its number, and the password wanted for it. */
    public record ResetRequest(
            @NotBlank(message = "البريد الإلكتروني مطلوب") @Email(message = "بريد إلكتروني غير صالح") String email,
            @NotBlank(message = "رقم الموبايل مطلوب")
            @Pattern(regexp = PhoneNumbers.MOBILE, message = "رقم الموبايل غير صحيح (11 رقماً يبدأ بـ 01)") String phone,
            @NotBlank(message = "كلمة المرور مطلوبة")
            @Size(min = 6, max = 72, message = "كلمة المرور بين 6 و72 حرفاً")
            @MaxPasswordBytes String password) {
        public ResetRequest {
            email = email == null ? null : email.trim().toLowerCase();
            phone = PhoneNumbers.normalize(phone);
        }
    }

    /** The new password works. {@code session}: signed in with it; null = the account
     *  can't sign in now (its request waits, was sent back, or it is suspended), and
     *  signing in says why. */
    public record ResetDone(String email, LoginResponse session) {}
}
