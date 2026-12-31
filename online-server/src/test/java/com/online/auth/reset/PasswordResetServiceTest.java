package com.online.auth.reset;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.auth.AuthService;
import com.online.auth.LoginRateLimiter;
import com.online.auth.dto.LoginResponse;
import com.online.auth.reset.PasswordResetDtos.ResetDone;
import com.online.auth.reset.PasswordResetDtos.ResetRequest;
import com.online.auth.security.PermissionService;
import com.online.auth.signup.SignupDtos.CodeBody;
import com.online.auth.signup.SignupRateLimiter;
import com.online.common.config.LoginSecurityProperties;
import com.online.common.config.SignupProperties;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.TooManyAttemptsException;
import com.online.rbac.entity.Permission;
import com.online.rbac.entity.Role;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import com.online.whatsapp.PhoneCodeService;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import com.online.whatsapp.PhoneCodeService.Proven;
import com.online.whatsapp.PhoneCodeService.Purpose;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** A forgotten password: whose it may be, and what changes only once the code is typed. */
class PasswordResetServiceTest {

    private static final String EMAIL = "ahmed25@gmail.com";
    private static final String PHONE = "01012345678";

    private final UserRepository users = mock(UserRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final PhoneCodeService codes = mock(PhoneCodeService.class);
    private final AuthService auth = mock(AuthService.class);
    private final PermissionService cache = mock(PermissionService.class);
    private final AppUser me = new AppUser();
    private final LoginResponse session = new LoginResponse("TOKEN", null);
    private final CodeSent sent = new CodeSent(UUID.randomUUID(), PHONE, 60, 4);
    private final ArgumentCaptor<String> kept = ArgumentCaptor.forClass(String.class);
    private PasswordResetService service;

    @BeforeEach
    void setUp() {
        service = new PasswordResetService(users, encoder, codes, auth, cache, new ObjectMapper(),
                mock(PlatformTransactionManager.class));
        me.setEmail(EMAIL);
        me.setPhone(PHONE);
        me.setPasswordHash("OLD");
        me.setStatus("active");
        me.setRoles(Set.of(role("STUDENT")));
        when(users.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(users.findByEmailIgnoreCase(EMAIL)).thenReturn(Optional.of(me));
        when(users.findWithAuthoritiesById(me.getId())).thenReturn(Optional.of(me));
        when(users.save(any(AppUser.class))).thenAnswer(i -> i.getArgument(0));
        when(encoder.encode("new-secret")).thenReturn("NEW");
        when(auth.issueSession(me)).thenReturn(session);
        when(codes.start(eq(Purpose.reset), isNull(), eq(PHONE), kept.capture())).thenReturn(sent);
        when(codes.verify(sent.id(), Purpose.reset, null, "123456"))
                .thenAnswer(i -> new Proven(sent.id(), null, PHONE, kept.getValue()));
    }

    private static Role role(String name) {
        Role r = new Role();
        r.setName(name);
        return r;
    }

    private static ResetRequest ask(String email, String phone) {
        return new ResetRequest(email, phone, "new-secret");
    }

    @Test
    void nothingChangesBeforeTheCodeAndThePasswordIsKeptHashed() {
        assertThat(service.start(ask(" Ahmed25@gmail.com", "٠١٠١٢٣٤٥٦٧٨"))).isEqualTo(sent);
        assertThat(kept.getValue()).contains("NEW").doesNotContain("new-secret");
        assertThat(me.getPasswordHash()).isEqualTo("OLD");

        Instant before = Instant.now();
        assertThat(service.confirm(sent.id(), "123456")).isEqualTo(new ResetDone(EMAIL, session));
        assertThat(me.getPasswordHash()).isEqualTo("NEW");
        assertThat(me.getSessionsValidAfter()).isAfterOrEqualTo(before); // other devices are out
        assertThat(me.getPhoneVerifiedAt()).isNotNull();
        verify(codes).spend(sent.id());
        verify(cache).evict(me.getId());
    }

    @Test
    void emailAndNumberMustBelongTogetherAndTheAnswerIsTheSame() {
        List<String> said = new java.util.ArrayList<>();
        for (ResetRequest r : List.of(ask(EMAIL, "01112345678"), ask("nobody25@gmail.com", PHONE))) {
            assertThatThrownBy(() -> service.start(r)).isInstanceOf(BusinessRuleException.class)
                    .satisfies(e -> said.add(e.getMessage()));
        }
        me.setPhone(null);
        assertThatThrownBy(() -> service.start(ask(EMAIL, PHONE))).satisfies(e -> said.add(e.getMessage()));
        assertThat(new HashSet<>(said)).hasSize(1);
        verifyNoInteractions(codes, encoder);
    }

    @Test
    void staffAccountsAreNotOpenedThisWay() {
        me.setRoles(Set.of(role("STUDENT"), role("ASSISTANT")));
        assertThatThrownBy(() -> service.start(ask(EMAIL, PHONE))).satisfies(e ->
                assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
        me.setRoles(Set.of(role("STUDENT")));
        me.setDirectPermissions(new HashSet<>(Set.of(new Permission())));
        assertThatThrownBy(() -> service.start(ask(EMAIL, PHONE))).isInstanceOf(BusinessRuleException.class);
        verifyNoInteractions(codes);
    }

    @Test
    void whoeverCannotSignInGetsThePasswordButNoSession() {
        for (String status : List.of("pending", "rejected", "inactive")) {
            me.setStatus(status);
            me.setPasswordHash("OLD");
            service.start(ask(EMAIL, PHONE));
            assertThat(service.confirm(sent.id(), "123456")).isEqualTo(new ResetDone(EMAIL, null));
            assertThat(me.getPasswordHash()).isEqualTo("NEW");
        }
        verify(auth, never()).issueSession(any());
    }

    @Test
    void anAccountThatChangedMeanwhileIsLeftAlone() {
        service.start(ask(EMAIL, PHONE));
        me.setPhone("01212345678");
        assertThatThrownBy(() -> service.confirm(sent.id(), "123456")).isInstanceOf(BusinessRuleException.class);
        me.setPhone(PHONE);
        me.setRoles(Set.of(role("ADMIN")));
        assertThatThrownBy(() -> service.confirm(sent.id(), "123456")).isInstanceOf(BusinessRuleException.class);
        assertThat(me.getPasswordHash()).isEqualTo("OLD");
    }

    @Test
    void triesAreLimitedAndTheOldWrongGuessesForgotten() {
        LoginRateLimiter signIns = new LoginRateLimiter(new LoginSecurityProperties(5, 20, 15, 15));
        PasswordResetController web = new PasswordResetController(service,
                new SignupRateLimiter(new SignupProperties(true, 5, 60)), signIns);
        MockHttpServletRequest http = new MockHttpServletRequest();
        String ip = com.online.common.web.ClientIp.of(http);
        for (int i = 0; i < 5; i++) signIns.failed(signIns.begin(EMAIL, ip));
        assertThat(signIns.begin(EMAIL, ip).blocked()).isTrue();

        web.start(ask(EMAIL, PHONE), http);
        web.confirm(sent.id(), new CodeBody("123456"), http);
        LoginRateLimiter.Attempt next = signIns.begin(EMAIL, ip);
        assertThat(next.blocked()).isFalse();

        for (int i = 0; i < 19; i++) web.start(ask(EMAIL, PHONE), http);
        assertThatThrownBy(() -> web.start(ask(EMAIL, PHONE), http)).isInstanceOf(TooManyAttemptsException.class);
    }
}
