package com.online.auth;

import com.online.auth.dto.AuthUser;
import com.online.auth.dto.LoginResponse;
import com.online.auth.security.JwtService;
import com.online.auth.security.PermissionService;
import com.online.auth.signup.SignupRequestService;
import com.online.common.exception.BusinessRuleException;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@Service
public class AuthService {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final SignupRequestService signupRequests;
    /** Checked when there is no real hash, so an unknown email costs the same
     *  bcrypt time as a known one (the response time can't reveal who is registered).
     *  Made by the same encoder, so it has the same cost factor. */
    private final String dummyHash;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, JwtService jwtService,
                       SignupRequestService signupRequests) {
        this.signupRequests = signupRequests;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.dummyHash = passwordEncoder.encode("no-account-" + UUID.randomUUID());
    }

    /**
     * Not one transaction, on purpose: bcrypt takes a good part of a second, and
     * a class signing in at once would keep every connection of the small pool
     * busy just waiting for it. The account comes with its roles and
     * permissions loaded, so nothing is read after the password check.
     */
    public LoginResponse login(String email, String password) {
        Instant asked = Instant.now();
        AppUser user = users.findByEmailIgnoreCase(email).orElse(null);
        String hash = user == null || user.getPasswordHash() == null || user.getPasswordHash().isBlank()
                ? null : user.getPasswordHash();
        boolean matches = passwordEncoder.matches(password, hash == null ? dummyHash : hash);
        if (hash == null || !matches) {
            if (user != null && "pending".equals(user.getStatus())) {
                throw new RequestSignInException("كلمة المرور غير صحيحة. وطلبك بهذا البريد ما زال قيد المراجعة، "
                        + "فلا يمكنك الدخول قبل الموافقة عليه");
            }
            if (user != null && "rejected".equals(user.getStatus())) {
                throw new RequestSignInException("كلمة المرور غير صحيحة. وطلبك بهذا البريد يحتاج إلى تعديل قبل الموافقة عليه. "
                        + "إذا نسيت كلمة المرور، فأنشئ الحساب من جديد بالبريد نفسه");
            }
            throw new BadCredentialsException("invalid");
        }
        if ("pending".equals(user.getStatus()) || "rejected".equals(user.getStatus())) {
            // The password was right, so this is the owner: say where the request
            // stands, or below that the account is suspended (owner, 2026-12-28).
            throw signupRequests.closed(user.getId(), user.getStatus());
        }
        if (!"active".equals(user.getStatus())) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "تم إيقاف حسابك. تواصل مع فريق المنصة لمعرفة السبب");
        }
        return issueSession(user, asked);
    }

    /** Token + client user for an already-verified account (login, signup), whose
     *  roles and permissions are loaded or can still be (inside a transaction). */
    public LoginResponse issueSession(AppUser user) {
        return issueSession(user, Instant.now());
    }

    /**
     * {@code since}: when the account was read. The token counts from then, so one
     * given on the old password while a new one was being saved is refused like
     * every older token; it never counts from before the last password change the
     * account was read with, or this sign-in itself would be refused.
     */
    private LoginResponse issueSession(AppUser user, Instant since) {
        AuthUser authUser = toAuthUser(user);
        String primaryRole = authUser.roles().isEmpty() ? "STUDENT" : authUser.roles().get(0);
        Instant from = PermissionService.sessionsFrom(user.getSessionsValidAfter());
        String token = jwtService.issue(user.getId(), primaryRole, from != null && from.isAfter(since) ? from : since);
        return new LoginResponse(token, authUser);
    }

    @Transactional(readOnly = true)
    public AuthUser me(UUID userId) {
        AppUser user = users.findWithAuthoritiesById(userId)
                .orElseThrow(() -> new BadCredentialsException("unknown"));
        return toAuthUser(user);
    }

    private AuthUser toAuthUser(AppUser user) {
        // Roles sorted by privilege so index 0 is the highest (client routing).
        List<String> roles = user.getRoles().stream()
                .map(r -> r.getName())
                .sorted(Comparator.comparingInt(this::rank).reversed())
                .toList();
        List<String> permissions = new ArrayList<>();
        user.getRoles().forEach(r -> r.getPermissions().forEach(p -> permissions.add(p.getCode())));
        user.getDirectPermissions().forEach(p -> permissions.add(p.getCode()));
        return new AuthUser(user.getId(), user.getFirstName(), user.getSecondName(),
                user.getEmail(), roles, permissions.stream().distinct().sorted().toList(),
                user.getAvatarUpdatedAt() == null ? null : user.getAvatarUpdatedAt().toEpochMilli());
    }

    private int rank(String role) {
        return switch (role) {
            case "SUPER_ADMIN" -> 4;
            case "ADMIN" -> 3;
            case "ASSISTANT" -> 2;
            case "STUDENT" -> 1;
            default -> 0;
        };
    }
}
