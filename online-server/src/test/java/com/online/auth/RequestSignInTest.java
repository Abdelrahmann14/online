package com.online.auth;

import com.online.auth.security.JwtService;
import com.online.auth.signup.SignupRequestService;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** What a wrong password is told: about a signup request yes, about an account that works no. */
class RequestSignInTest {

    private final UserRepository users = mock(UserRepository.class);
    private final AuthService auth = new AuthService(users, mock(PasswordEncoder.class), mock(JwtService.class),
            mock(SignupRequestService.class));

    private void account(String status) {
        AppUser u = new AppUser();
        u.setEmail("ahmed25@gmail.com");
        u.setPasswordHash("HASH");
        u.setStatus(status);
        when(users.findByEmailIgnoreCase(anyString())).thenReturn(Optional.of(u));
    }

    @Test
    void aWrongPasswordStillHearsAboutTheRequest() {
        account("pending");
        assertThatThrownBy(() -> auth.login("ahmed25@gmail.com", "guess"))
                .isInstanceOf(BadCredentialsException.class).hasMessageContaining("قيد المراجعة");
        account("rejected");
        assertThatThrownBy(() -> auth.login("ahmed25@gmail.com", "guess"))
                .isInstanceOf(BadCredentialsException.class).hasMessageContaining("يحتاج إلى تعديل");
    }

    @Test
    void nothingIsSaidAboutOtherAccountsOrUnknownEmails() {
        for (String status : new String[] {"active", "inactive"}) {
            account(status);
            assertThatThrownBy(() -> auth.login("ahmed25@gmail.com", "guess")).isExactlyInstanceOf(BadCredentialsException.class);
        }
        when(users.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        assertThatThrownBy(() -> auth.login("nobody25@gmail.com", "guess")).isExactlyInstanceOf(BadCredentialsException.class);
    }
}
