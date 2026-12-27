package com.online.common.config;

import com.online.rbac.entity.Role;
import com.online.rbac.repository.RoleRepository;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SeedRunnerTest {

    private final UserRepository users = mock(UserRepository.class);
    private final RoleRepository roles = mock(RoleRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final SeedRunner seed = new SeedRunner(users, roles, encoder);

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(seed, "email", "admin@example.com");
        ReflectionTestUtils.setField(seed, "password", "seed-password");
        Role superAdmin = new Role();
        superAdmin.setName("SUPER_ADMIN");
        when(roles.findByName("SUPER_ADMIN")).thenReturn(Optional.of(superAdmin));
        when(encoder.encode(any())).thenReturn("hash");
    }

    @Test
    void whoeverTakesTheOldSeedAddressIsNotMadeSuperAdmin() {
        AppUser stranger = new AppUser();
        stranger.setPasswordHash("theirs");
        when(users.findByEmailIgnoreCase("admin@example.com")).thenReturn(Optional.of(stranger));
        when(users.countActiveByRoleName("SUPER_ADMIN")).thenReturn(1L);

        seed.run();

        assertThat(stranger.getRoles()).isEmpty();
        verify(users, never()).save(any());
    }

    @Test
    void withNoSuperAdminLeftTheSeedAccountIsOneAgain() {
        AppUser owner = new AppUser();
        owner.setPasswordHash("kept");
        when(users.findByEmailIgnoreCase("admin@example.com")).thenReturn(Optional.of(owner));

        seed.run();

        assertThat(owner.getRoles()).extracting(Role::getName).containsExactly("SUPER_ADMIN");
        assertThat(owner.getPasswordHash()).isEqualTo("kept");
    }

    @Test
    void theExampleSecretFromThePublicRepositoryIsRefused() {
        try (ValidatorFactory f = Validation.buildDefaultValidatorFactory()) {
            assertThat(f.getValidator().validate(
                    new JwtProperties("change-me-to-a-random-string-at-least-32-chars-long", 720))).isNotEmpty();
            assertThat(f.getValidator().validate(new JwtProperties("s".repeat(48), 720))).isEmpty();
        }
    }
}
