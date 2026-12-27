package com.online.common.config;

import com.online.rbac.entity.Role;
import com.online.rbac.repository.RoleRepository;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Ensures a SUPER_ADMIN member exists after migrations, using SEED_ADMIN_* env.
 * Does nothing while an active one exists: otherwise, once the super admin moves
 * to another email, whoever signs up with the old address would be made super
 * admin by the next restart. With none left (a new database, or a way back in)
 * it creates the user if the email is unseen, else gives that account the role
 * and, if it has none, the password. Never overwrites an existing password. No
 * credentials are hard-coded.
 */
@Component
public class SeedRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(SeedRunner.class);

    private final UserRepository users;
    private final RoleRepository roles;
    private final PasswordEncoder passwordEncoder;

    @Value("${SEED_ADMIN_EMAIL:}")      private String email;
    @Value("${SEED_ADMIN_PASSWORD:}")   private String password;
    @Value("${SEED_ADMIN_FIRST_NAME:Super}")  private String firstName;
    @Value("${SEED_ADMIN_SECOND_NAME:Admin}") private String secondName;

    public SeedRunner(UserRepository users, RoleRepository roles, PasswordEncoder passwordEncoder) {
        this.users = users;
        this.roles = roles;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (email.isBlank() || password.isBlank()) {
            log.warn("SEED_ADMIN_EMAIL/PASSWORD not set - skipping super admin seed");
            return;
        }
        if (users.countActiveByRoleName("SUPER_ADMIN") > 0) return;
        Role superAdmin = roles.findByName("SUPER_ADMIN")
                .orElseThrow(() -> new IllegalStateException("SUPER_ADMIN role missing (V2 seed not applied?)"));

        AppUser user = users.findByEmailIgnoreCase(email).orElse(null);
        if (user == null) {
            user = new AppUser();
            user.setFirstName(firstName);
            user.setSecondName(secondName);
            user.setEmail(email);
            user.setStatus("active");
            user.setPasswordHash(passwordEncoder.encode(password));
            user.getRoles().add(superAdmin);
            users.save(user);
            log.info("Seeded the SUPER_ADMIN user");
            return;
        }
        boolean changed = false;
        if (user.getPasswordHash() == null || user.getPasswordHash().isBlank()) {
            user.setPasswordHash(passwordEncoder.encode(password));
            changed = true;
        }
        if (user.getRoles().stream().noneMatch(r -> "SUPER_ADMIN".equals(r.getName()))) {
            user.getRoles().add(superAdmin);
            changed = true;
        }
        if (changed) {
            users.save(user);
            log.info("Gave the SEED_ADMIN_EMAIL account the SUPER_ADMIN role");
        }
    }
}
