package com.online.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

public record LoginRequest(
        @NotBlank(message = "البريد الإلكتروني مطلوب") @Email(message = "بريد إلكتروني غير صالح") String email,
        @NotBlank(message = "كلمة المرور مطلوبة") String password
) {}
