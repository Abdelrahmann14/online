package com.online.rbac;

import com.online.auth.security.GrantGuard;
import com.online.auth.security.PermissionService;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.DuplicateResourceException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.rbac.dto.RoleDto;
import com.online.rbac.entity.Permission;
import com.online.rbac.entity.Role;
import com.online.rbac.repository.PermissionRepository;
import com.online.rbac.repository.RoleRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class RoleService {

    private static final Set<String> SYSTEM_ROLES = Set.of("SUPER_ADMIN", "ADMIN", "ASSISTANT", "STUDENT");

    private final RoleRepository roles;
    private final PermissionRepository permissions;
    private final PermissionService permissionCache;
    private final GrantGuard guard;

    public RoleService(RoleRepository roles, PermissionRepository permissions, PermissionService permissionCache,
                       GrantGuard guard) {
        this.roles = roles;
        this.permissions = permissions;
        this.permissionCache = permissionCache;
        this.guard = guard;
    }

    @Transactional(readOnly = true)
    public List<RoleDto> list() {
        return roles.findAllByOrderByNameAsc().stream().map(RoleDto::of).toList();
    }

    @Transactional(readOnly = true)
    public RoleDto get(UUID id) {
        return RoleDto.of(load(id));
    }

    @Transactional
    public RoleDto create(String name) {
        if (roles.existsByNameIgnoreCase(name)) {
            throw new DuplicateResourceException("اسم الدور موجود بالفعل");
        }
        Role role = new Role();
        role.setName(name);
        return RoleDto.of(roles.save(role));
    }

    @Transactional
    public RoleDto rename(UUID id, String name) {
        Role role = load(id);
        if (SYSTEM_ROLES.contains(role.getName())) {
            throw new BusinessRuleException("لا يمكن تعديل اسم دور نظامي");
        }
        if (!role.getName().equalsIgnoreCase(name) && roles.existsByNameIgnoreCase(name)) {
            throw new DuplicateResourceException("اسم الدور موجود بالفعل");
        }
        role.setName(name);
        RoleDto dto = RoleDto.of(roles.save(role));
        // The name is part of the authorities: GrantGuard.checkNotPeer compares it,
        // and a cached old one would hide colleagues who hold the same role.
        permissionCache.evictAll();
        return dto;
    }

    @Transactional
    public RoleDto setPermissions(UUID id, List<UUID> permissionIds) {
        Role role = load(id);
        if (GrantGuard.SUPER_ADMIN.equals(role.getName()) && !guard.callerIsSuperAdmin()) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "لا يمكنك تعديل هذا الدور");
        }
        Set<UUID> wanted = new HashSet<>(permissionIds);
        List<Permission> resolved = permissions.findAllById(wanted);
        if (resolved.size() != wanted.size()) throw new ResourceNotFoundException("صلاحية غير موجودة");
        // Only newly added permissions are checked: the caller must hold each one.
        Set<UUID> current = role.getPermissions().stream().map(Permission::getId).collect(Collectors.toSet());
        if (!wanted.containsAll(current)) {
            if (GrantGuard.SUPER_ADMIN.equals(role.getName())) {
                throw new BusinessRuleException(HttpStatus.FORBIDDEN, "لا يمكن تقليل صلاحيات دور المدير العام");
            }
            // Reducing a role: the caller must hold everything it has.
            guard.checkCanReduceRole(role);
        }
        guard.checkCanGrantPermissions(resolved.stream().filter(p -> !current.contains(p.getId())).toList());
        role.getPermissions().clear();
        role.getPermissions().addAll(resolved);
        RoleDto dto = RoleDto.of(roles.save(role));
        // A role's grants changed: drop cached authorities so it takes effect now.
        permissionCache.evictAll();
        return dto;
    }

    @Transactional
    public void delete(UUID id) {
        Role role = load(id);
        if (SYSTEM_ROLES.contains(role.getName())) {
            throw new BusinessRuleException("لا يمكن حذف دور نظامي");
        }
        guard.checkCanReduceRole(role);
        roles.delete(role);
        permissionCache.evictAll();
    }

    private Role load(UUID id) {
        return roles.findWithPermissionsById(id)
                .orElseThrow(() -> new ResourceNotFoundException("الدور غير موجود"));
    }
}
