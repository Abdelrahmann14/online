package com.online.signupform;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** The "number" field must refuse values whose plain form would be huge. */
class SignupNumberTest {

    @Test
    void ordinaryNumbersParse() {
        assertThat(SignupFormService.parseNumber("17")).isEqualByComparingTo("17");
        assertThat(SignupFormService.parseNumber("-2.50")).isEqualByComparingTo("-2.5");
        assertThat(SignupFormService.parseNumber("٣٫٥")).isEqualByComparingTo("3.5");
        assertThat(SignupFormService.parseNumber("1e20")).isEqualByComparingTo(new BigDecimal("1e20"));
        assertThat(SignupFormService.parseNumber("1".repeat(30))).isNotNull();
    }

    @Test
    void hugeExponentsAndLongInputsAreRefusedBeforeFormatting() {
        assertThat(SignupFormService.parseNumber("1e999999999")).isNull();
        assertThat(SignupFormService.parseNumber("1E-999999999")).isNull();
        assertThat(SignupFormService.parseNumber("1e21")).isNull();
        assertThat(SignupFormService.parseNumber("0.000000000000000000001")).isNull(); // scale 21
        assertThat(SignupFormService.parseNumber("1".repeat(31))).isNull();
        assertThat(SignupFormService.parseNumber("1.0E300")).isNull(); // a JSON double, as text
    }

    @Test
    void nonNumbersAreRefused() {
        assertThat(SignupFormService.parseNumber("abc")).isNull();
        assertThat(SignupFormService.parseNumber("Infinity")).isNull();
        assertThat(SignupFormService.parseNumber("")).isNull();
    }
}
