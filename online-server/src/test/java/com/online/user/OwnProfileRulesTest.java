package com.online.user;

import com.online.auth.AuthService;
import com.online.auth.security.GrantGuard;
import com.online.auth.security.PermissionService;
import com.online.auth.signup.SignupRateLimiter;
import com.online.auth.signup.SignupSettings;
import com.online.auth.signup.SignupSettings.Rules;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.common.config.SignupProperties;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.common.exception.TooManyAttemptsException;
import com.online.rbac.entity.Role;
import com.online.rbac.repository.PermissionRepository;
import com.online.rbac.repository.RoleRepository;
import com.online.signupform.SignupFormService;
import com.online.user.dto.UserRequests.StudentProfile;
import com.online.user.dto.UserRequests.UpdateProfile;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import com.online.whatsapp.PhoneCodeService;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import com.online.whatsapp.PhoneCodeService.Proven;
import com.online.whatsapp.PhoneCodeService.Purpose;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

/** A student changes their grade, school, own number and password, and nothing else. */
class OwnProfileRulesTest {

    private static final String OLD = "01012345678";
    private static final String NEW = "01212345678";
    private static final String PASSWORD = "secret123";

    private final UserRepository users = mock(UserRepository.class);
    private final GradeRepository grades = mock(GradeRepository.class);
    private final SignupFormService form = mock(SignupFormService.class);
    private final SignupSettings settings = mock(SignupSettings.class);
    private final PhoneCodeService codes = mock(PhoneCodeService.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final AppUser me = new AppUser();
    private final Grade grade = new Grade();
    private UserService service;
    private OwnPhoneService phones;

    @BeforeEach
    void setUp() {
        service = new UserService(users, mock(RoleRepository.class), mock(PermissionRepository.class), grades,
                mock(PasswordEncoder.class), mock(PermissionService.class), form, new GrantGuard(),
                mock(AuthService.class), mock(NamedParameterJdbcTemplate.class));
        phones = new OwnPhoneService(users, settings, codes,
                new SignupRateLimiter(new SignupProperties(true, 5, 60)), encoder, mock(PlatformTransactionManager.class));
        me.setPasswordHash("HASH");
        when(encoder.matches(PASSWORD, "HASH")).thenReturn(true);
        me.setFirstName("أحمد");
        me.setSecondName("علي");
        me.setPhone(OLD);
        me.setPhoneVerifiedAt(Instant.now());
        me.setRoles(Set.of(role("STUDENT")));
        grade.setActive(true);
        grade.setLabelAr("الأول");
        when(users.findWithAuthoritiesById(me.getId())).thenReturn(Optional.of(me));
        when(users.findById(me.getId())).thenReturn(Optional.of(me));
        when(users.save(any(AppUser.class))).thenAnswer(i -> i.getArgument(0));
        when(grades.findById(grade.getId())).thenReturn(Optional.of(grade));
    }

    private static Role role(String name) {
        Role r = new Role();
        r.setName(name);
        return r;
    }

    private UpdateProfile everything() {
        return new UpdateProfile("محمود", "حسن", NEW, "female", null, Map.of("parent_phone", NEW));
    }

    @Test
    void aStudentCannotUseTheFullEdit() {
        assertThatThrownBy(() -> service.updateProfile(me.getId(), everything()))
                .isInstanceOf(BusinessRuleException.class)
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
        assertThat(me.getFirstName()).isEqualTo("أحمد");
        assertThat(me.getPhone()).isEqualTo(OLD);
        verifyNoInteractions(form);
    }

    @Test
    void staffKeepTheFullEditAndATypedNumberIsNotVerified() {
        me.setRoles(Set.of(role("ADMIN")));
        service.updateProfile(me.getId(), everything());
        assertThat(me.getFirstName()).isEqualTo("محمود");
        assertThat(me.getPhone()).isEqualTo(NEW);
        assertThat(me.getPhoneVerifiedAt()).isNull();
    }

    @Test
    void gradeAndSchoolOnly() {
        service.updateOwnStudentProfile(me.getId(), new StudentProfile(grade.getId(), "مدرسة النور"));
        assertThat(me.getGradeId()).isEqualTo(grade.getId());
        verify(form).updateAnswers(me, Map.of("school", "مدرسة النور"));
        assertThatThrownBy(() -> service.updateOwnStudentProfile(me.getId(), new StudentProfile(UUID.randomUUID(), null)))
                .isInstanceOf(FieldValidationException.class);
    }

    @Test
    void aRequestIsNotSwitchedOnFromTheMembersPage() {
        me.setStatus("pending");
        assertThatThrownBy(() -> service.changeStatus(me.getId(), "active")).isInstanceOf(BusinessRuleException.class);
        assertThat(me.getStatus()).isEqualTo("pending");
    }

    @Test
    void aNewNumberWaitsForItsCode() {
        when(settings.get()).thenReturn(new Rules(true, true));
        CodeSent sent = new CodeSent(UUID.randomUUID(), NEW, 60, 4);
        when(codes.start(Purpose.phone, me.getId(), NEW, null)).thenReturn(sent);
        assertThat(phones.change(me.getId(), PASSWORD, NEW)).isEqualTo(sent);
        verify(codes).requireOnWhatsApp(Map.of("phone", NEW));
        assertThat(me.getPhone()).isEqualTo(OLD);

        when(codes.verify(sent.id(), Purpose.phone, me.getId(), "123456"))
                .thenReturn(new Proven(sent.id(), me.getId(), NEW, null));
        phones.confirm(me.getId(), sent.id(), "123456");
        assertThat(me.getPhone()).isEqualTo(NEW);
        verify(codes).spend(sent.id());
    }

    @Test
    void aDeviceLeftSignedInIsNotEnoughToMoveTheNumber() {
        when(settings.get()).thenReturn(new Rules(false, true));
        assertThatThrownBy(() -> phones.change(me.getId(), "guess", NEW))
                .isInstanceOf(FieldValidationException.class).hasMessageContaining("كلمة المرور الحالية");
        assertThat(me.getPhone()).isEqualTo(OLD);
        verifyNoInteractions(codes);
    }

    @Test
    void withTheCheckOffItChangesAtOnce() {
        when(settings.get()).thenReturn(new Rules(false, true));
        assertThat(phones.change(me.getId(), PASSWORD, NEW)).isNull();
        assertThat(me.getPhone()).isEqualTo(NEW);
        assertThat(me.getPhoneVerifiedAt()).isNull();
        verifyNoMoreInteractions(codes);
    }

    @Test
    void notTheSameOneNorWithoutEnd() {
        when(settings.get()).thenReturn(new Rules(true, true));
        assertThatThrownBy(() -> phones.change(me.getId(), PASSWORD, OLD)).hasMessageContaining("رقمك الحالي");
        for (int i = 0; i < 19; i++) {
            assertThatThrownBy(() -> phones.change(me.getId(), PASSWORD, OLD)).isInstanceOf(FieldValidationException.class);
        }
        assertThatThrownBy(() -> phones.change(me.getId(), PASSWORD, NEW)).isInstanceOf(TooManyAttemptsException.class);
        verifyNoInteractions(codes);
    }
}
