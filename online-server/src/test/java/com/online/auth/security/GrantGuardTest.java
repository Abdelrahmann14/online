package com.online.auth.security;

import com.online.common.exception.BusinessRuleException;
import com.online.rbac.entity.Permission;
import com.online.rbac.entity.Role;
import com.online.user.entity.AppUser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Arrays;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GrantGuardTest {

    private final GrantGuard guard = new GrantGuard();

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void staffCannotManageAnAccountHoldingPermissionsTheyLack() {
        signIn(UUID.randomUUID(), "ROLE_ASSISTANT", "PERM_read:users", "PERM_update:users");
        AppUser admin = user(role("ADMIN", "read:users", "update:users", "delete:courses"));

        assertForbidden(admin);
    }

    @Test
    void directPermissionsOfTheTargetCountToo() {
        signIn(UUID.randomUUID(), "ROLE_ADMIN", "PERM_read:users", "PERM_update:users");
        AppUser assistant = user(role("ASSISTANT", "read:users"));
        assistant.getDirectPermissions().add(permission("associate:roles:permissions"));

        assertForbidden(assistant);
    }

    @Test
    void staffMayManageAccountsWhosePermissionsTheyAllHold() {
        signIn(UUID.randomUUID(), "ROLE_ADMIN", "PERM_read:users", "PERM_update:users", "PERM_create:vouchers");
        AppUser student = user(role("STUDENT"));
        AppUser assistant = user(role("ASSISTANT", "read:users", "create:vouchers"));

        assertThatCode(() -> guard.checkCanManage(student)).doesNotThrowAnyException();
        assertThatCode(() -> guard.checkCanManage(assistant)).doesNotThrowAnyException();
    }

    @Test
    void onlyASuperAdminManagesASuperAdmin() {
        AppUser superAdmin = user(role(GrantGuard.SUPER_ADMIN, "read:users"));

        // Holding every permission is not enough.
        signIn(UUID.randomUUID(), "ROLE_ADMIN", "PERM_read:users", "PERM_update:users");
        assertForbidden(superAdmin);

        signIn(UUID.randomUUID(), "ROLE_SUPER_ADMIN", "PERM_read:users");
        assertThatCode(() -> guard.checkCanManage(superAdmin)).doesNotThrowAnyException();
        // A SUPER_ADMIN manages anyone, whatever they hold.
        AppUser loaded = user(role("ADMIN", "delete:courses", "create:roles"));
        assertThatCode(() -> guard.checkCanManage(loaded)).doesNotThrowAnyException();
    }

    @Test
    void aCallerMayStillManageTheirOwnAccount() {
        UUID me = UUID.randomUUID();
        // e.g. the cached authorities are a moment behind a grant just added
        signIn(me, "ROLE_ASSISTANT", "PERM_update:users");
        AppUser self = user(role("ASSISTANT", "update:users", "create:vouchers"));
        self.setId(me);

        assertThatCode(() -> guard.checkCanManage(self)).doesNotThrowAnyException();
    }

    private void assertForbidden(AppUser target) {
        assertThatThrownBy(() -> guard.checkCanManage(target))
                .isInstanceOf(BusinessRuleException.class)
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
    }

    private static void signIn(UUID userId, String... authorities) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                userId.toString(), null, Arrays.stream(authorities).map(SimpleGrantedAuthority::new).toList()));
    }

    private static AppUser user(Role role) {
        AppUser u = new AppUser();
        u.getRoles().add(role);
        return u;
    }

    private static Role role(String name, String... permissions) {
        Role r = new Role();
        r.setName(name);
        for (String code : permissions) r.getPermissions().add(permission(code));
        return r;
    }

    private static Permission permission(String code) {
        Permission p = new Permission();
        p.setCode(code);
        return p;
    }
}
