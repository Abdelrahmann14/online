package com.online.auth.signup;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.auth.AuthService;
import com.online.auth.signup.SignupDtos.ReturnedForm;
import com.online.auth.signup.SignupDtos.SignupRequest;
import com.online.auth.signup.SignupDtos.SignupResult;
import com.online.auth.signup.SignupSettings.Rules;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.common.config.SignupProperties;
import com.online.common.exception.FieldValidationException;
import com.online.rbac.entity.Role;
import com.online.rbac.repository.RoleRepository;
import com.online.signupform.SignupField;
import com.online.signupform.SignupFieldDtos.ExtraField;
import com.online.signupform.SignupFieldDtos.FieldView;
import com.online.signupform.SignupFormService;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import com.online.whatsapp.PhoneCodeService;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import com.online.whatsapp.PhoneCodeService.Proven;
import com.online.whatsapp.PhoneCodeService.Purpose;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** The four ways a signup goes, by staff's two switches. */
class SignupServiceTest {

    private static final String PHONE = "01012345678";
    private static final String PARENT = "01112345678";

    private final UserRepository users = mock(UserRepository.class);
    private final SignupSettings settings = mock(SignupSettings.class);
    private final SignupRequestService requests = mock(SignupRequestService.class);
    private final PhoneCodeService codes = mock(PhoneCodeService.class);
    private final AuthService auth = mock(AuthService.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final SignupFormService signupForm = mock(SignupFormService.class);
    private final Grade grade = new Grade();
    private SignupService service;

    @BeforeEach
    void setUp() {
        GradeRepository grades = mock(GradeRepository.class);
        grade.setActive(true);
        when(grades.findById(grade.getId())).thenReturn(Optional.of(grade));
        RoleRepository roles = mock(RoleRepository.class);
        when(roles.findByName("STUDENT")).thenReturn(Optional.of(new Role()));
        when(encoder.encode("secret123")).thenReturn("HASH");
        SignupFormService form = signupForm;
        SignupField parent = new SignupField();
        parent.setFieldKey("parent_phone");
        when(form.validate(anyMap(), anyMap()))
                .thenReturn(new SignupFormService.Answers(Map.of(parent, PARENT)));
        when(users.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        when(form.asSent(any())).thenReturn(Map.of("parent_phone", PARENT));
        when(users.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        service = new SignupService(users, grades, roles, encoder, auth, new SignupProperties(true, 5, 60), form,
                settings, requests, codes, new ObjectMapper(), mock(PlatformTransactionManager.class));
    }

    private SignupRequest form() {
        return new SignupRequest("أحمد", "محمد علي", "ahmed25@gmail.com", "secret123", PHONE, grade.getId(), "male",
                Map.of("parent_phone", PARENT, "not_on_the_form", "JUNK"), "");
    }

    private AppUser saved() {
        ArgumentCaptor<AppUser> u = ArgumentCaptor.forClass(AppUser.class);
        verify(users).saveAndFlush(u.capture());
        return u.getValue();
    }

    @Test
    void bothSwitchesOffSignsInAtOnce() {
        when(settings.get()).thenReturn(new Rules(false, false));
        SignupResult r = service.register(form());
        assertThat(r.step()).isEqualTo("done");
        assertThat(saved().getStatus()).isEqualTo("active");
        verify(auth).issueSession(any());
        verifyNoInteractions(codes);
        verify(requests, never()).open(any(), any());
    }

    @Test
    void reviewKeepsTheAccountClosed() {
        when(settings.get()).thenReturn(new Rules(false, true));
        SignupResult r = service.register(form());
        assertThat(r.step()).isEqualTo("review");
        assertThat(r.session()).isNull();
        AppUser u = saved();
        assertThat(r.request_id()).isEqualTo(u.getId());
        assertThat(u.getStatus()).isEqualTo("pending");
        assertThat(u.getPhoneVerifiedAt()).isNull();
        verify(requests).open(u.getId(), null);
        verifyNoInteractions(auth);
    }

    @Test
    void theCheckAsksForBothNumbersAndCreatesNothingBeforeTheCode() {
        when(settings.get()).thenReturn(new Rules(true, true));
        CodeSent sent = new CodeSent(UUID.randomUUID(), PHONE, 60, 4);
        ArgumentCaptor<String> kept = ArgumentCaptor.forClass(String.class);
        when(codes.start(eq(Purpose.signup), isNull(), eq(PHONE), kept.capture())).thenReturn(sent);

        SignupResult r = service.register(form());
        assertThat(r.step()).isEqualTo("code");
        assertThat(r.code()).isEqualTo(sent);
        verify(codes).requireOnWhatsApp(Map.of("phone", PHONE, "parent_phone", PARENT));
        verify(users, never()).saveAndFlush(any());
        assertThat(kept.getValue()).contains("HASH").doesNotContain("secret123", "JUNK");

        when(codes.verify(sent.id(), Purpose.signup, null, "123456"))
                .thenReturn(new Proven(sent.id(), null, PHONE, kept.getValue()));
        assertThat(service.confirm(sent.id(), "123456").step()).isEqualTo("review");
        AppUser u = saved();
        assertThat(u.getEmail()).isEqualTo("ahmed25@gmail.com");
        assertThat(u.getPasswordHash()).isEqualTo("HASH");
        assertThat(u.getPhoneVerifiedAt()).isNotNull();
        InOrder order = inOrder(codes, users);
        order.verify(codes).spend(sent.id());
        order.verify(users).saveAndFlush(any());
    }

    @Test
    void aTypedNumberIsLookedUpOnlyWhileTheCheckIsOn() {
        when(codes.onWhatsApp(PHONE)).thenReturn(false);
        when(settings.get()).thenReturn(new Rules(false, true));
        assertThat(service.onWhatsApp(PHONE)).isNull();
        verifyNoInteractions(codes);
        when(settings.get()).thenReturn(new Rules(true, true));
        assertThat(service.onWhatsApp(PHONE)).isFalse();
    }

    @Test
    void aNumberNotOnWhatsAppStopsItThere() {
        when(settings.get()).thenReturn(new Rules(true, false));
        doThrow(new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, "phone", "x"))
                .when(codes).requireOnWhatsApp(any());
        assertThatThrownBy(() -> service.register(form())).isInstanceOf(FieldValidationException.class);
        verify(codes, never()).start(any(), any(), any(), any());
        verify(users, never()).saveAndFlush(any());
    }

    @Test
    void aTakenEmailIsRefusedButARejectedRequestMayAskAgain() {
        when(settings.get()).thenReturn(new Rules(false, true));
        AppUser old = new AppUser();
        when(users.findByEmailIgnoreCase("ahmed25@gmail.com")).thenReturn(Optional.of(old));
        assertThatThrownBy(() -> service.register(form())).hasMessageContaining("مسجّل من قبل");
        old.setStatus("pending");
        assertThatThrownBy(() -> service.register(form())).hasMessageContaining("قيد المراجعة");
        verify(requests, never()).dropRejected(any());
        old.setStatus("rejected");
        when(requests.dropRejected("ahmed25@gmail.com")).thenReturn("اكتب اسمك الرباعي");
        assertThat(service.register(form()).step()).isEqualTo("review");
        InOrder order = inOrder(requests, users);
        order.verify(requests).dropRejected("ahmed25@gmail.com");
        order.verify(users).saveAndFlush(any());
        // Staff see beside the corrected request what they had asked for.
        order.verify(requests).open(any(), eq("اكتب اسمك الرباعي"));
    }

    /** Same student, another email, while the first request waits (owner, 2026-12-31). */
    @Test
    void theSameNameAndNumberDoNotAskTwice() {
        when(settings.get()).thenReturn(new Rules(true, true));
        when(requests.alreadyWaiting("أحمد محمد علي", PHONE)).thenReturn(true);
        assertThatThrownBy(() -> service.register(form())).isInstanceOf(FieldValidationException.class)
                .hasMessageContaining("قيد المراجعة");
        verifyNoInteractions(codes);
        verify(users, never()).saveAndFlush(any());
    }

    @Test
    void onlyItsOwnerOpensARequestSentBack() {
        AppUser u = new AppUser();
        u.setFirstName("أحمد");
        u.setSecondName("محمد علي");
        u.setEmail("ahmed25@gmail.com");
        u.setPasswordHash("HASH");
        u.setStatus("rejected");
        when(users.findByEmailIgnoreCase("ahmed25@gmail.com")).thenReturn(Optional.of(u));
        when(encoder.matches("secret123", "HASH")).thenReturn(true);
        when(requests.reason(u.getId())).thenReturn("اكتب اسمك الرباعي");
        when(signupForm.extraFields(u.getId())).thenReturn(List.of(
                new ExtraField(new FieldView(null, "school", "المدرسة", "text", null, null, List.of(), null, null, true), "النور", "النور"),
                new ExtraField(new FieldView(null, "city", "المدينة", "text", null, null, List.of(), null, null, true), null, null)));

        ReturnedForm r = service.returned("ahmed25@gmail.com", "secret123");
        assertThat(r.reason()).isEqualTo("اكتب اسمك الرباعي");
        assertThat(r.answers()).isEqualTo(Map.of("school", "النور"));

        assertThatThrownBy(() -> service.returned("ahmed25@gmail.com", "guess")).isInstanceOf(BadCredentialsException.class);
        assertThatThrownBy(() -> service.returned("nobody25@gmail.com", "secret123")).isInstanceOf(BadCredentialsException.class);
        u.setStatus("active"); // a member's data is not read from here, even with the password
        assertThatThrownBy(() -> service.returned("ahmed25@gmail.com", "secret123")).hasMessageContaining("ليس في انتظار تعديل");
    }

    /** Another signup with the email got in between the check and the insert: it stays, the unique index refuses ours. */
    @Test
    void onlyARejectedAccountEverMakesRoom() {
        when(settings.get()).thenReturn(new Rules(false, true));
        AppUser winner = new AppUser();
        winner.setStatus("pending");
        when(users.findByEmailIgnoreCase("ahmed25@gmail.com")).thenReturn(Optional.empty(), Optional.empty(), Optional.of(winner));
        service.register(form());
        verify(users, never()).delete(any());
    }
}
