package com.online.auth.signup;

import com.online.auth.security.PermissionService;
import com.online.common.exception.FieldValidationException;
import com.online.signupform.SignupFormService;
import com.online.whatsapp.WhatsAppOutbox;
import com.online.whatsapp.WhatsAppProperties;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Which accounts staff's decisions and a new signup may touch. */
class SignupRequestServiceTest {

    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final WhatsAppOutbox outbox = mock(WhatsAppOutbox.class);
    private final SignupRequestService service = new SignupRequestService(jdbc, mock(SignupFormService.class),
            mock(PermissionService.class), outbox, new WhatsAppProperties(null, null, null, null));

    private Object approvedFrom(String from) {
        ArgumentCaptor<SqlParameterSource> p = ArgumentCaptor.forClass(SqlParameterSource.class);
        assertThat(service.approve(List.of(UUID.randomUUID()), from, UUID.randomUUID(), true)).isZero();
        verify(jdbc, org.mockito.Mockito.atLeastOnce()).queryForList(anyString(), p.capture());
        return p.getValue().getValue("from");
    }

    @Test
    void approvingTheWaitingListLeavesOutWhatAColleagueRejected() {
        assertThat(approvedFrom("pending")).isEqualTo(List.of("pending"));
        assertThat(approvedFrom("rejected")).isEqualTo(List.of("rejected"));
        assertThat(approvedFrom(null)).isEqualTo(List.of("pending", "rejected"));
    }

    /** Kept messages would all go out on the day a number is linked. */
    @Test
    void withNoNumberLinkedNoApprovalMessageIsKept() {
        UUID student = UUID.randomUUID(), staff = UUID.randomUUID();
        when(jdbc.queryForList(contains("status = 'active'"), any(SqlParameterSource.class))).thenReturn(List.of(
                Map.of("id", student, "first_name", "أحمد", "email", "ahmed25@gmail.com", "phone", "01012345678")));
        assertThat(service.approve(List.of(student), "pending", staff, false)).isEqualTo(1);
        verifyNoInteractions(outbox);
        assertThat(service.approve(List.of(student), "pending", staff, true)).isEqualTo(1);
        verify(outbox).add(eq(student), eq("01012345678"), eq("approved"), contains("أحمد"));
    }

    @Test
    void aNewSignupReplacesARejectedAccountOnly() {
        when(jdbc.queryForList(contains("status = 'rejected'"), any(SqlParameterSource.class), eq(String.class)))
                .thenReturn(List.of("اكتب اسمك الرباعي"));
        assertThat(service.dropRejected("ahmed25@gmail.com")).isEqualTo("اكتب اسمك الرباعي");
    }

    /** The sign-in page offers the form again on seeing "returned". */
    @Test
    void aRequestSentBackSaysWhatToCorrect() {
        when(jdbc.queryForList(anyString(), any(SqlParameterSource.class), eq(String.class)))
                .thenReturn(List.of("اكتب اسمك الرباعي."));
        assertThatThrownBy(() -> service.whyClosed(UUID.randomUUID(), "rejected"))
                .isInstanceOf(FieldValidationException.class)
                .satisfies(e -> assertThat(((FieldValidationException) e).getErrors().get("returned"))
                        .contains("اكتب اسمك الرباعي. صحّح"));
        assertThat(service.whyClosed(UUID.randomUUID(), "pending")).contains("قيد المراجعة");
    }
}
