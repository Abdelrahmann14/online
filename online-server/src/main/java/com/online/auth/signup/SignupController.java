package com.online.auth.signup;

import com.online.auth.dto.LoginResponse;
import com.online.auth.signup.SignupDtos.SignupOptions;
import com.online.auth.signup.SignupDtos.SignupRequest;
import com.online.common.exception.TooManyAttemptsException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Public student signup. Both endpoints are permitAll (see SecurityConfig). */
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
    public LoginResponse register(@Valid @RequestBody SignupRequest req, HttpServletRequest http) {
        String ip = clientIp(http);
        // The slot is taken before creating, so a parallel burst can't all pass.
        if (!rateLimiter.tryReserve(ip)) {
            throw new TooManyAttemptsException("محاولات تسجيل كثيرة من هذا الجهاز. حاول بعد ساعة");
        }
        boolean created = false;
        try {
            LoginResponse res = service.register(req);
            created = true;
            return res;
        } finally {
            if (!created) rateLimiter.releaseCreated(ip);
        }
    }

    /** The TCP peer. X-Forwarded-For is client-controlled, so it's never read here;
     *  behind a proxy, server.forward-headers-strategy makes Spring resolve it. */
    private String clientIp(HttpServletRequest http) {
        return http.getRemoteAddr();
    }
}
