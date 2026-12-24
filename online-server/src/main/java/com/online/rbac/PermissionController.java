package com.online.rbac;

import com.online.rbac.dto.PermissionDto;
import com.online.rbac.repository.PermissionRepository;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/permissions")
public class PermissionController {

    private final PermissionRepository permissions;

    public PermissionController(PermissionRepository permissions) {
        this.permissions = permissions;
    }

    /** All permission codes, for the role editor and assignment wizard. */
    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:permissions')")
    public List<PermissionDto> list() {
        return permissions.findAll(Sort.by("code")).stream().map(PermissionDto::of).toList();
    }
}
