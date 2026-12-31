package com.online.auth.reset;

import com.online.auth.LoginRateLimiter;
import com.online.auth.reset.PasswordResetDtos.ResetDone;
import com.online.auth.reset.PasswordResetDtos.ResetRequest;
import com.online.auth.signup.SignupDtos.CodeBody;
import com.online.auth.signup.SignupRateLimiter;
import com.online.common.exception.TooManyAttemptsException;
import com.online.common.web.ClientIp;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * "Forgot my password", permitAll (see SecurityConfig). As with a signup, the
 * code is addressed by the verification's random id, which only the browser that
 * asked for it was given.
 */
@RestController
@RequestMapping("/api/auth/reset")
public class PasswordResetController {

    private final PasswordResetService service;
    private final SignupRateLimiter limiter;
    private final LoginRateLimiter signIns;

    public PasswordResetController(PasswordResetService service, SignupRateLimiter limiter, LoginRateLimiter signIns) {
        this.service = service;
        this.limiter = limiter;
        this.signIns = signIns;
    }

    @PostMapping
    public CodeSent start(@Valid @RequestBody ResetRequest req, HttpServletRequest http) {
        // Each try tells whether an email and a number belong together: not without end.
        if (!limiter.tryAttempt("reset:" + ClientIp.of(http))) {
            throw new TooManyAttemptsException("محاولات كثيرة لتغيير كلمة المرور من هذا الجهاز. حاول بعد ساعة");
        }
        return service.start(req);
    }

    @PostMapping("/{id}")
    public ResetDone confirm(@PathVariable UUID id, @Valid @RequestBody CodeBody body, HttpServletRequest http) {
        ResetDone done = service.confirm(id, body.code());
        // The wrong guesses that brought them here must not keep the new password out.
        signIns.forgive(done.email(), ClientIp.of(http));
        return done;
    }

    @PostMapping("/{id}/resend")
    public CodeSent resend(@PathVariable UUID id) {
        return service.resend(id);
    }

    /** The page was reloaded (a phone does that while WhatsApp is open). */
    @GetMapping("/{id}")
    public CodeSent code(@PathVariable UUID id) {
        return service.state(id);
    }
}
