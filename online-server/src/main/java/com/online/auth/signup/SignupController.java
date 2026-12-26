package com.online.auth.signup;

import com.online.auth.signup.SignupDtos.CodeBody;
import com.online.auth.signup.SignupDtos.SignupOptions;
import com.online.auth.signup.SignupDtos.SignupRequest;
import com.online.auth.signup.SignupDtos.SignupResult;
import com.online.common.exception.TooManyAttemptsException;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * Public student signup, all permitAll (see SecurityConfig). Confirming the
 * number is addressed by the verification's random id, which only the browser
 * that sent the form was given.
 */
@RestController
@RequestMapping("/api/auth/signup")
public class SignupController {

    private final SignupService service;
    private final SignupRateLimiter rateLimiter;

    public SignupController(SignupService service, SignupRateLimiter rateLimiter) {
        this.service = service;
        this.rateLimiter = rateLimiter;
    }

    /** Whether signup is open + the grades a student can pick. */
    @GetMapping("/options")
    public SignupOptions options() {
        return service.options();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SignupResult register(@Valid @RequestBody SignupRequest req, HttpServletRequest http) {
        String ip = clientIp(http);
        // The slot is taken before creating, so a parallel burst can't all pass.
        if (!rateLimiter.tryReserve(ip)) {
            throw new TooManyAttemptsException("محاولات تسجيل كثيرة من هذا الجهاز. حاول بعد ساعة");
        }
        boolean created = false;
        try {
            SignupResult res = service.register(req);
            created = !"code".equals(res.step()); // no account until the code is typed
            return res;
        } finally {
            if (!created) rateLimiter.releaseCreated(ip);
        }
    }

    @PostMapping("/codes/{id}")
    @ResponseStatus(HttpStatus.CREATED)
    public SignupResult confirm(@PathVariable UUID id, @Valid @RequestBody CodeBody body, HttpServletRequest http) {
        SignupResult res = service.confirm(id, body.code());
        rateLimiter.countCreated(clientIp(http));
        return res;
    }

    @PostMapping("/codes/{id}/resend")
    public CodeSent resend(@PathVariable UUID id) {
        return service.resend(id);
    }

    /** The page was reloaded (a phone does that while WhatsApp is open). */
    @GetMapping("/codes/{id}")
    public CodeSent code(@PathVariable UUID id) {
        return service.codeState(id);
    }

    /** The TCP peer. X-Forwarded-For is client-controlled, so it's never read here;
     *  behind a proxy, server.forward-headers-strategy makes Spring resolve it. */
    private String clientIp(HttpServletRequest http) {
        return http.getRemoteAddr();
    }
}
