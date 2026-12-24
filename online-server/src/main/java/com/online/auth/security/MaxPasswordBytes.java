package com.online.auth.security;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.nio.charset.StandardCharsets;

/**
 * A new password must fit bcrypt: it reads only the first 72 UTF-8 bytes, so
 * anything after them would be silently ignored (two passwords sharing those
 * bytes would both work). Counted in bytes, not characters: an Arabic letter is
 * 2 bytes. Put on every field that SETS a password, never on login (an older
 * password that is longer must still sign in). null passes; @NotBlank covers it.
 */
@Documented
@Constraint(validatedBy = MaxPasswordBytes.Validator.class)
@Target({ElementType.FIELD, ElementType.METHOD, ElementType.PARAMETER, ElementType.ANNOTATION_TYPE})
@Retention(RetentionPolicy.RUNTIME)
public @interface MaxPasswordBytes {

    int MAX = 72;

    String message() default "كلمة المرور طويلة جداً. الحد الأقصى 72 حرفاً إنجليزياً أو 36 حرفاً عربياً";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<MaxPasswordBytes, String> {
        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            return fits(value);
        }

        public static boolean fits(String password) {
            return password == null || password.getBytes(StandardCharsets.UTF_8).length <= MAX;
        }
    }
}
