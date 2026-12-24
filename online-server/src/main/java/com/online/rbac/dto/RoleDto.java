package com.online.rbac.dto;

import com.online.rbac.entity.Role;

import java.util.List;
import java.util.UUID;

public record RoleDto(UUID id, String name, List<PermissionDto> permissions) {
    public static RoleDto of(Role r) {
        List<PermissionDto> perms = r.getPermissions().stream()
                .map(PermissionDto::of)
                .sorted((a, b) -> a.code().compareTo(b.code()))
                .toList();
        return new RoleDto(r.getId(), r.getName(), perms);
    }
}
