package com.online.signupform;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.common.exception.FieldValidationException;
import com.online.user.entity.AppUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Saving a member's answers after staff changed the form they were given on. */
class MemberAnswersTest {

    private final SignupFieldRepository fields = mock(SignupFieldRepository.class);
    private final UserFieldValueRepository values = mock(UserFieldValueRepository.class);
    private final SignupFormService service = new SignupFormService(fields, values, new ObjectMapper());
    private final AppUser member = new AppUser();
    private final List<SignupField> form = new ArrayList<>();
    private final List<UserFieldValue> stored = new ArrayList<>();

    @BeforeEach
    void setUp() {
        member.setPhone("01012345678");
        when(fields.findAll()).thenReturn(form);
        when(values.findByUserId(member.getId())).thenReturn(stored);
    }

    private SignupField field(String key, String type, String options, String answer) {
        SignupField f = new SignupField();
        f.setFieldKey(key);
        f.setLabel(key);
        f.setType(type);
        f.setOptions(options);
        form.add(f);
        if (answer != null) {
            UserFieldValue v = new UserFieldValue();
            v.setUserId(member.getId());
            v.setFieldId(f.getId());
            v.setValue(answer);
            stored.add(v);
        }
        return f;
    }

    @Test
    void anAnswerSentBackAsItWasDoesNotStopTheRest() {
        field("branch", "select", "[\"علمي\",\"أدبي\"]", "عام");
        field("days", "multiselect", "[\"السبت\",\"الأحد\"]", "[\"الجمعة\",\"السبت\"]");
        field("school", "text", null, "النور").setMinValue(30);
        field("city", "text", null, "طنطا");
        service.updateAnswers(member, Map.of("branch", "عام", "days", List.of("الجمعة", "السبت"),
                "school", "النور", "city", "المنصورة"));
        ArgumentCaptor<UserFieldValue> saved = ArgumentCaptor.forClass(UserFieldValue.class);
        verify(values).save(saved.capture());
        assertThat(saved.getValue().getValue()).isEqualTo("المنصورة");
    }

    @Test
    void aNewAnswerFollowsTheFormAsItIsNow() {
        field("branch", "select", "[\"علمي\",\"أدبي\"]", "عام");
        field("days", "multiselect", "[\"السبت\",\"الأحد\"]", "[\"الجمعة\"]");
        // The old pick may stay beside a new one; one that was never theirs may not come in.
        assertThatCode(() -> service.updateAnswers(member, Map.of("days", List.of("الجمعة", "الأحد"))))
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> service.updateAnswers(member, Map.of("days", List.of("الخميس"))))
                .isInstanceOf(FieldValidationException.class);
        assertThatThrownBy(() -> service.updateAnswers(member, Map.of("branch", "أزهري")))
                .isInstanceOf(FieldValidationException.class);
    }

    @Test
    void anUnchangedParentNumberIsStillNotTheStudentsOwn() {
        field("parent_phone", "phone", null, "01112345678");
        member.setPhone("01112345678"); // changed in the same save
        assertThatThrownBy(() -> service.updateAnswers(member, Map.of("parent_phone", "01112345678")))
                .hasMessageContaining("ولي الأمر");
        verify(values, never()).save(any());
    }

    @Test
    void emptyClearsOnlyWhatIsOptional() {
        SignupField notes = field("notes", "textarea", null, "شيء");
        notes.setRequired(false);
        field("school", "text", null, "النور");
        service.updateAnswers(member, Map.of("notes", ""));
        verify(values).deleteAll(List.of(stored.get(0)));
        assertThatThrownBy(() -> service.updateAnswers(member, Map.of("school", " ")))
                .hasMessageContaining("مطلوب");
    }

    @Test
    void checkedAnswersKeepTheShapeOfTheForm() {
        Map<SignupField, String> v = new LinkedHashMap<>();
        v.put(field("ok", "checkbox", null, null), "true");
        v.put(field("days", "multiselect", "[]", null), "[\"السبت\"]");
        v.put(field("city", "text", null, null), "طنطا");
        assertThat(service.asSent(new SignupFormService.Answers(v)))
                .isEqualTo(Map.of("ok", true, "days", List.of("السبت"), "city", "طنطا"));
    }
}
