package com.online.rbac.dto;

import com.online.rbac.entity.Permission;

import java.util.UUID;

public record PermissionDto(UUID id, String code) {
    public static PermissionDto of(Permission p) {
        return new PermissionDto(p.getId(), p.getCode());
    }
}
