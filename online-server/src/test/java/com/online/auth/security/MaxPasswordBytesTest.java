package com.online.auth.security;

import com.online.auth.signup.SignupDtos.SignupRequest;
import com.online.user.dto.UserRequests.ChangePassword;
import com.online.user.dto.UserRequests.SetPassword;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/** bcrypt reads only 72 UTF-8 bytes: longer new passwords are refused. */
class MaxPasswordBytesTest {

    private static ValidatorFactory factory;
    private static Validator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    @Test
    void countsBytesNotCharacters() {
        assertThat(MaxPasswordBytes.Validator.fits("a".repeat(72))).isTrue();
        assertThat(MaxPasswordBytes.Validator.fits("a".repeat(73))).isFalse();
        assertThat(MaxPasswordBytes.Validator.fits("ب".repeat(36))).isTrue();   // 72 bytes
        assertThat(MaxPasswordBytes.Validator.fits("ب".repeat(37))).isFalse();  // 74 bytes
        assertThat(MaxPasswordBytes.Validator.fits(null)).isTrue();
    }

    @Test
    void everyPlaceThatSetsAPasswordChecksIt() {
        String tooLong = "ب".repeat(40); // 40 characters, 80 bytes

        assertThat(messages(validator.validate(new SetPassword(tooLong)))).contains(MESSAGE);
        assertThat(messages(validator.validate(new ChangePassword("old-password", tooLong)))).contains(MESSAGE);
        assertThat(messages(validator.validate(new SignupRequest("محمد", "أحمد علي", "ahmed12@gmail.com", tooLong,
                "01012345678", UUID.randomUUID(), "male", Map.of(), null)))).contains(MESSAGE);

        assertThat(validator.validate(new SetPassword("ب".repeat(36)))).isEmpty();
    }

    private static final String MESSAGE = "كلمة المرور طويلة جداً. الحد الأقصى 72 حرفاً إنجليزياً أو 36 حرفاً عربياً";

    private static <T> Set<String> messages(Set<ConstraintViolation<T>> violations) {
        return violations.stream().map(ConstraintViolation::getMessage).collect(Collectors.toSet());
    }
}
