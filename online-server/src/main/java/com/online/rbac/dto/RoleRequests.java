package com.online.rbac.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public final class RoleRequests {
    private RoleRequests() {}

    public record CreateRole(
            @NotBlank(message = "اسم الدور مطلوب") @Size(max = 60, message = "اسم الدور طويل جداً (60 حرفاً كحد أقصى)") String name
    ) {
        public CreateRole {
            name = clean(name);
        }
    }

    public record UpdateRole(
            @NotBlank(message = "اسم الدور مطلوب") @Size(max = 60, message = "اسم الدور طويل جداً (60 حرفاً كحد أقصى)") String name
    ) {
        public UpdateRole {
            name = clean(name);
        }
    }

    /** The whole new set; an empty list takes everything away, a missing one is a mistake. */
    public record SetPermissions(
            @NotNull(message = "حدّد صلاحيات الدور")
            List<@NotNull(message = "صلاحية غير صالحة") UUID> permission_ids
    ) {}

    /** "ADMIN " would pass the unique check beside "ADMIN" and look the same on screen. */
    private static String clean(String name) {
        return name == null ? null : name.strip().replaceAll("\\s+", " ");
    }
}
