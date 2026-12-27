package com.online.user;

import com.online.auth.signup.SignupRateLimiter;
import com.online.common.config.SignupProperties;
import com.online.common.exception.TooManyAttemptsException;
import com.online.user.dto.UserRequests.ChangePassword;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/** The current password cannot be guessed without end from a device left signed in. */
class OwnPasswordTriesTest {

    private final UserService service = mock(UserService.class);
    private final ProfileController profile = new ProfileController(service, mock(AvatarService.class),
            mock(OwnPhoneService.class), new SignupRateLimiter(new SignupProperties(true, 5, 60)));

    @Test
    void afterTwentyTriesItWaits() {
        UUID me = UUID.randomUUID();
        ChangePassword guess = new ChangePassword("guess", "secret123");
        for (int i = 0; i < 20; i++) profile.changePassword(me.toString(), guess);
        assertThatThrownBy(() -> profile.changePassword(me.toString(), guess)).isInstanceOf(TooManyAttemptsException.class);
        verify(service, times(20)).changeOwnPassword(eq(me), any());
        assertThatCode(() -> profile.changePassword(UUID.randomUUID().toString(), guess)).doesNotThrowAnyException();
    }
}
