package com.online.user;

import com.online.auth.signup.SignupRateLimiter;
import com.online.auth.signup.SignupSettings;
import com.online.common.exception.FieldValidationException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.exception.TooManyAttemptsException;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import com.online.whatsapp.PhoneCodeService;
import com.online.whatsapp.PhoneCodeService.CodeSent;
import com.online.whatsapp.PhoneCodeService.Proven;
import com.online.whatsapp.PhoneCodeService.Purpose;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * A member changing their own mobile. Same rule as signing up: with the
 * WhatsApp check on, the new number must be on WhatsApp and takes the old
 * one's place only when the code sent to it is typed. The password is asked for
 * too: a forgotten one is reset through this number, so a device left signed in
 * must not be enough to move it.
 */
@Service
public class OwnPhoneService {

    private final UserRepository users;
    private final SignupSettings settings;
    private final PhoneCodeService codes;
    private final SignupRateLimiter limiter;
    private final PasswordEncoder passwordEncoder;
    private final TransactionTemplate tx;

    public OwnPhoneService(UserRepository users, SignupSettings settings, PhoneCodeService codes,
                           SignupRateLimiter limiter, PasswordEncoder passwordEncoder,
                           PlatformTransactionManager txManager) {
        this.users = users;
        this.settings = settings;
        this.codes = codes;
        this.limiter = limiter;
        this.passwordEncoder = passwordEncoder;
        this.tx = new TransactionTemplate(txManager);
    }

    /** Null = changed at once (the check is off); otherwise the code to type. */
    public CodeSent change(UUID userId, String password, String phone) {
        // Each try can guess the password or ask WhatsApp about a number: not without end.
        if (!limiter.tryAttempt("phone:" + userId)) {
            throw new TooManyAttemptsException("محاولات كثيرة لتغيير الرقم. حاول بعد ساعة");
        }
        String hash = load(userId).getPasswordHash();
        if (hash == null || !passwordEncoder.matches(password, hash)) {
            throw new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, "current_password", "كلمة المرور الحالية غير صحيحة");
        }
        boolean verify = settings.get().verify_whatsapp();
        tx.executeWithoutResult(s -> {
            AppUser u = load(userId);
            check(u, phone);
            if (!verify) save(u, phone, null);
        });
        if (!verify) return null;
        codes.requireOnWhatsApp(Map.of("phone", phone));
        return codes.start(Purpose.phone, userId, phone, null);
    }

    public void confirm(UUID userId, UUID verificationId, String code) {
        Proven proven = codes.verify(verificationId, Purpose.phone, userId, code);
        tx.executeWithoutResult(s -> {
            codes.spend(proven.id());
            AppUser u = load(userId);
            check(u, proven.phone());
            save(u, proven.phone(), Instant.now());
        });
    }

    public CodeSent resend(UUID userId, UUID verificationId) {
        return codes.resend(verificationId, Purpose.phone, userId);
    }

    private void check(AppUser u, String phone) {
        if (phone.equals(u.getPhone())) {
            throw new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, "phone", "هذا هو رقمك الحالي");
        }
    }

    private void save(AppUser u, String phone, Instant verifiedAt) {
        u.setPhone(phone);
        u.setPhoneVerifiedAt(verifiedAt);
        users.save(u);
    }

    private AppUser load(UUID id) {
        return users.findById(id).orElseThrow(() -> new ResourceNotFoundException("العضو غير موجود"));
    }
}
