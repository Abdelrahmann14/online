package com.online.signupform;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.common.exception.FieldValidationException;
import com.online.signupform.SignupFieldDtos.FieldBody;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A text field whose minimum is above the effective maximum would block every signup. */
class SignupMinMaxTest {

    private final SignupFieldRepository fields = mock(SignupFieldRepository.class);
    private final SignupFormService service = new SignupFormService(fields, mock(UserFieldValueRepository.class),
            new ObjectMapper());

    {
        when(fields.save(any(SignupField.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private static FieldBody text(String type, Integer min, Integer max) {
        return new FieldBody("المدرسة", type, null, null, null, min, max, true, true);
    }

    @Test
    void minimumAboveTheDefaultMaximumIsRefused() {
        assertMin(() -> service.create(text("text", 200, null)));
        assertMin(() -> service.create(text("textarea", 1001, null)));
    }

    @Test
    void sensibleBoundsAreAccepted() {
        assertThatCode(() -> service.create(text("text", 190, null))).doesNotThrowAnyException();
        assertThatCode(() -> service.create(text("textarea", 1500, 2000))).doesNotThrowAnyException();
        assertThat(SignupFormService.effectiveMax("text", null)).isEqualTo(190);
        assertThat(SignupFormService.effectiveMax("textarea", null)).isEqualTo(1000);
    }

    private static void assertMin(org.assertj.core.api.ThrowableAssert.ThrowingCallable call) {
        assertThatThrownBy(call).isInstanceOf(FieldValidationException.class)
                .satisfies(e -> assertThat(((FieldValidationException) e).getErrors().get("min_value"))
                        .contains("الحد الأدنى أكبر من الحد الأقصى"));
    }
}
