package com.online.rbac;

import com.online.auth.security.GrantGuard;
import com.online.auth.security.PermissionService;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.rbac.dto.RoleRequests.CreateRole;
import com.online.rbac.dto.RoleRequests.SetPermissions;
import com.online.rbac.entity.Permission;
import com.online.rbac.entity.Role;
import com.online.rbac.repository.PermissionRepository;
import com.online.rbac.repository.RoleRepository;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RoleRulesTest {

    private final RoleRepository roles = mock(RoleRepository.class);
    private final PermissionRepository permissions = mock(PermissionRepository.class);
    private final PermissionService cache = mock(PermissionService.class);
    private final RoleService service = new RoleService(roles, permissions, cache, new GrantGuard());

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    /** Two managers cannot strip each other one by one; nor both at once through the role they share. */
    @Test
    void nobodyButASuperAdminReducesOrDeletesTheRoleTheyHold() {
        Role mine = stored(role("مدير محتوى", "read:users", "delete:roles", "associate:roles:permissions"));
        signIn("ROLE_مدير محتوى", "PERM_read:users", "PERM_delete:roles", "PERM_associate:roles:permissions");

        assertThatThrownBy(() -> service.setPermissions(mine.getId(), List.of()))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("دورك");
        assertThatThrownBy(() -> service.delete(mine.getId()))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("دورك");

        Role other = stored(role("مصحح", "read:users"));
        service.setPermissions(other.getId(), List.of());
        assertThat(other.getPermissions()).isEmpty();

        signIn("ROLE_SUPER_ADMIN");
        service.delete(mine.getId());
        verify(roles).delete(mine);
    }

    @Test
    void aRenameIsSeenByThePeerCheckAtOnce() {
        Role role = stored(role("مصحح", "read:users"));
        signIn("ROLE_SUPER_ADMIN");
        service.rename(role.getId(), "مراجع");
        verify(cache).evictAll();
    }

    @Test
    void anUnknownPermissionChangesNothing() {
        Role role = stored(role("مصحح", "read:users"));
        signIn("ROLE_SUPER_ADMIN");
        when(permissions.findAllById(any())).thenReturn(List.of());
        assertThatThrownBy(() -> service.setPermissions(role.getId(), List.of(UUID.randomUUID())))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThat(role.getPermissions()).hasSize(1);
    }

    @Test
    void aRequestWithoutTheListIsRefusedNotReadAsNoPermissions() {
        try (ValidatorFactory f = Validation.buildDefaultValidatorFactory()) {
            var v = f.getValidator();
            assertThat(v.validate(new SetPermissions(null))).isNotEmpty();
            assertThat(v.validate(new SetPermissions(Collections.singletonList(null)))).isNotEmpty();
            assertThat(v.validate(new SetPermissions(List.of()))).isEmpty();
            assertThat(new CreateRole("  ADMIN  ").name()).isEqualTo("ADMIN");
            assertThat(v.validate(new CreateRole("   "))).isNotEmpty();
        }
    }

    private Role stored(Role r) {
        when(roles.findWithPermissionsById(r.getId())).thenReturn(Optional.of(r));
        when(roles.save(r)).thenReturn(r);
        return r;
    }

    private static Role role(String name, String... codes) {
        Role r = new Role();
        r.setName(name);
        for (String code : codes) {
            Permission p = new Permission();
            p.setCode(code);
            r.getPermissions().add(p);
        }
        return r;
    }

    private static void signIn(String... authorities) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                UUID.randomUUID().toString(), null, Arrays.stream(authorities).map(SimpleGrantedAuthority::new).toList()));
    }
}
