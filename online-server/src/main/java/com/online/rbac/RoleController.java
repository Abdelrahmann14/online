package com.online.rbac;

import com.online.rbac.dto.RoleDto;
import com.online.rbac.dto.RoleRequests.CreateRole;
import com.online.rbac.dto.RoleRequests.SetPermissions;
import com.online.rbac.dto.RoleRequests.UpdateRole;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/roles")
public class RoleController {

    private final RoleService service;

    public RoleController(RoleService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:roles')")
    public List<RoleDto> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_read:roles')")
    public RoleDto get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:roles')")
    public RoleDto create(@Valid @RequestBody CreateRole req) {
        return service.create(req.name());
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_update:roles')")
    public RoleDto rename(@PathVariable UUID id, @Valid @RequestBody UpdateRole req) {
        return service.rename(id, req.name());
    }

    @PutMapping("/{id}/permissions")
    @PreAuthorize("hasAuthority('PERM_associate:roles:permissions')")
    public RoleDto setPermissions(@PathVariable UUID id, @Valid @RequestBody SetPermissions req) {
        return service.setPermissions(id, req.permission_ids());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('PERM_delete:roles')")
    public void delete(@PathVariable UUID id) {
        service.delete(id);
    }
}
