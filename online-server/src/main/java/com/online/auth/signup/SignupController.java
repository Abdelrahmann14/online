package com.online.auth.signup;

import com.online.auth.LoginRateLimiter;
import com.online.auth.dto.LoginRequest;
import com.online.auth.signup.SignupDtos.CodeBody;
import com.online.auth.signup.SignupDtos.NumberAnswer;
import com.online.auth.signup.SignupDtos.NumberBody;
import com.online.auth.signup.SignupDtos.RequestState;
import com.online.auth.signup.SignupDtos.ReturnedForm;
import com.online.auth.signup.SignupDtos.SignupOptions;
import com.online.auth.signup.SignupDtos.SignupRequest;
import com.online.auth.signup.SignupDtos.SignupResult;
import com.online.common.exception.TooManyAttemptsException;
import com.online.common.web.ClientIp;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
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
    private final SignupRequestService requests;
    private final SignupRateLimiter rateLimiter;
    private final LoginRateLimiter signIns;

    public SignupController(SignupService service, SignupRequestService requests, SignupRateLimiter rateLimiter,
                            LoginRateLimiter signIns) {
        this.requests = requests;
        this.signIns = signIns;
        this.service = service;
        this.rateLimiter = rateLimiter;
    }

    /** Whether signup is open + the grades a student can pick. */
    @GetMapping("/options")
    public SignupOptions options() {
        return service.options();
    }

    /** Is this number on WhatsApp? Asked by the form once a number is typed whole (not in the address: it is personal). */
    @PostMapping("/numbers")
    public NumberAnswer number(@Valid @RequestBody NumberBody body, HttpServletRequest http) {
        // Past the limit the form simply shows nothing; sending it still checks both numbers.
        return new NumberAnswer(rateLimiter.tryNumber(clientIp(http)) ? service.onWhatsApp(body.phone()) : null);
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

    /** Where a sent request stands, by the id only the browser that sent it was given. */
    @GetMapping("/requests/{id}")
    public RequestState request(@PathVariable UUID id) {
        return new RequestState(requests.state(id));
    }

    /**
     * The form of a request staff sent back, for whoever knows its password.
     * It answers whether a password is right, so its tries are the sign-in's tries.
     */
    @PostMapping("/returned")
    public ReturnedForm returned(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        LoginRateLimiter.Attempt attempt = signIns.begin(req.email(), clientIp(http));
        if (attempt.blocked()) throw tooManySignIns();
        boolean settled = false;
        try {
            ReturnedForm form = service.returned(req.email(), req.password());
            signIns.succeeded(attempt);
            settled = true;
            return form;
        } catch (BadCredentialsException e) {
            signIns.failed(attempt);
            settled = true;
            if (attempt.accountLocked()) throw tooManySignIns();
            throw e;
        } finally {
            if (!settled) signIns.abandoned(attempt);
        }
    }

    private static TooManyAttemptsException tooManySignIns() {
        return new TooManyAttemptsException("محاولات كثيرة. حاول بعد قليل");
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

    private static String clientIp(HttpServletRequest http) {
        return ClientIp.of(http);
    }
}
