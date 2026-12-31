package com.online.auth.reset;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.auth.AuthService;
import com.online.auth.reset.PasswordResetDtos.ResetDone;
import com.online.auth.reset.PasswordResetDtos.ResetRequest;
import com.online.auth.security.GrantGuard;
import com.online.auth.security.PermissionService;
import com.online.common.exception.BusinessRuleException;
import com.online.common.util.PhoneNumbers;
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
import java.util.UUID;

/**
 * A student who forgot the password: the new one takes effect once the code sent
 * to the account's number is typed; until then the old one keeps working.
 *
 * <p>Email and number are asked for together, and a code goes out only when both
 * belong to one account. So nobody can have codes sent to a student by knowing an
 * email, no part of anyone's number is ever shown, and the answer does not tell
 * which of the two was wrong. Students only: a staff account opens everybody's
 * data, so its password is changed by whoever manages it.
 */
@Service
public class PasswordResetService {

    /** Kept with the code. The password is hashed before it is kept anywhere. */
    record Wanted(UUID user, String password_hash) {}

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final PhoneCodeService codes;
    private final AuthService authService;
    private final PermissionService permissionCache;
    private final ObjectMapper json;
    private final TransactionTemplate tx;

    public PasswordResetService(UserRepository users, PasswordEncoder passwordEncoder, PhoneCodeService codes,
                                AuthService authService, PermissionService permissionCache, ObjectMapper json,
                                PlatformTransactionManager txManager) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.codes = codes;
        this.authService = authService;
        this.permissionCache = permissionCache;
        this.json = json;
        this.tx = new TransactionTemplate(txManager);
    }

    /** Not one transaction: bcrypt and WhatsApp are both slow. */
    public CodeSent start(ResetRequest req) {
        AppUser u = users.findByEmailIgnoreCase(req.email()).orElse(null);
        if (u == null || !req.phone().equals(PhoneNumbers.normalize(u.getPhone()))) {
            throw new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "لا يوجد حساب بهذا البريد وهذا الرقم معًا. راجع الاثنين كما كتبتهما عند التسجيل");
        }
        if (!GrantGuard.isStudentOnly(u)) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN,
                    "هذا حساب من فريق المنصة. اطلب تغيير كلمة مروره ممن يدير الحسابات");
        }
        return codes.start(Purpose.reset, null, req.phone(),
                write(new Wanted(u.getId(), passwordEncoder.encode(req.password()))));
    }

    /** The code was typed: the new password replaces the old one, and every device is signed out. */
    public ResetDone confirm(UUID verificationId, String code) {
        Proven proven = codes.verify(verificationId, Purpose.reset, null, code);
        Wanted wanted = read(proven.form());
        return tx.execute(s -> {
            codes.spend(proven.id());
            AppUser u = users.findWithAuthoritiesById(wanted.user()).orElse(null);
            // Up to half an hour passed: it must still be that student's number.
            if (u == null || !proven.phone().equals(PhoneNumbers.normalize(u.getPhone())) || !GrantGuard.isStudentOnly(u)) {
                throw new BusinessRuleException("تغيّرت بيانات هذا الحساب. ابدأ من جديد");
            }
            u.setPasswordHash(wanted.password_hash());
            u.setSessionsValidAfter(Instant.now());
            if (u.getPhoneVerifiedAt() == null) u.setPhoneVerifiedAt(Instant.now());
            AppUser saved = users.save(u);
            permissionCache.evict(u.getId());
            return new ResetDone(u.getEmail(), "active".equals(u.getStatus()) ? authService.issueSession(saved) : null);
        });
    }

    public CodeSent resend(UUID verificationId) {
        return codes.resend(verificationId, Purpose.reset, null);
    }

    public CodeSent state(UUID verificationId) {
        return codes.state(verificationId, Purpose.reset, null);
    }

    private String write(Wanted w) {
        try {
            return json.writeValueAsString(w);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private Wanted read(String s) {
        try {
            return json.readValue(s, Wanted.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
