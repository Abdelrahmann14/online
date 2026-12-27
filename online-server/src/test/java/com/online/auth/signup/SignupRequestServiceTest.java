package com.online.auth.signup;

import com.online.auth.security.PermissionService;
import com.online.signupform.SignupFormService;
import com.online.whatsapp.WhatsAppOutbox;
import com.online.whatsapp.WhatsAppProperties;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/** Which accounts staff's decisions and a new signup may touch. */
class SignupRequestServiceTest {

    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final SignupRequestService service = new SignupRequestService(jdbc, mock(SignupFormService.class),
            mock(PermissionService.class), mock(WhatsAppOutbox.class), mock(WhatsAppProperties.class));

    private Object approvedFrom(String from) {
        ArgumentCaptor<SqlParameterSource> p = ArgumentCaptor.forClass(SqlParameterSource.class);
        assertThat(service.approve(List.of(UUID.randomUUID()), from, UUID.randomUUID())).isZero();
        verify(jdbc, org.mockito.Mockito.atLeastOnce()).queryForList(anyString(), p.capture());
        return p.getValue().getValue("from");
    }

    @Test
    void approvingTheWaitingListLeavesOutWhatAColleagueRejected() {
        assertThat(approvedFrom("pending")).isEqualTo(List.of("pending"));
        assertThat(approvedFrom("rejected")).isEqualTo(List.of("rejected"));
        assertThat(approvedFrom(null)).isEqualTo(List.of("pending", "rejected"));
    }

    @Test
    void aNewSignupReplacesARejectedAccountOnly() {
        service.dropRejected("ahmed25@gmail.com");
        verify(jdbc).update(contains("status = 'rejected'"), org.mockito.ArgumentMatchers.any(SqlParameterSource.class));
    }
}
