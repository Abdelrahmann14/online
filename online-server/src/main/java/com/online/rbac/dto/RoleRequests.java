package com.online.rbac.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public final class RoleRequests {
    private RoleRequests() {}

    public record CreateRole(
            @NotBlank(message = "اسم الدور مطلوب") @Size(max = 60, message = "اسم الدور طويل جداً (60 حرفاً كحد أقصى)") String name
    ) {}

    public record UpdateRole(
            @NotBlank(message = "اسم الدور مطلوب") @Size(max = 60, message = "اسم الدور طويل جداً (60 حرفاً كحد أقصى)") String name
    ) {}

    public record SetPermissions(List<UUID> permission_ids) {}
}
