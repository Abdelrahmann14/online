package com.online.user;

import com.online.user.dto.UserDetail;
import com.online.user.dto.UserRequests.AssignPermissions;
import com.online.user.dto.UserRequests.AssignRoles;
import com.online.user.dto.UserRequests.ChangeStatus;
import com.online.user.dto.UserRequests.CreateUser;
import com.online.user.dto.UserRequests.SetPassword;
import com.online.user.dto.UserRequests.UpdateUser;
import com.online.user.dto.UserSummary;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final UserService service;
    private final AvatarService avatars;

    public UserController(UserService service, AvatarService avatars) {
        this.service = service;
        this.avatars = avatars;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PERM_read:users')")
    public Page<UserSummary> list(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String source,
            @RequestParam(name = "grade_id", required = false) UUID gradeId,
            @RequestParam(required = false) String gender,
            @RequestParam(required = false) String role,
            /* Signup day range, inclusive, in Egypt time. */
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @PageableDefault(size = 10, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        ZoneId cairo = ZoneId.of("Africa/Cairo");
        return service.search(new UserFilter(q, status, source, gradeId, gender, role,
                from == null ? null : from.atStartOfDay(cairo).toInstant(),
                to == null ? null : to.plusDays(1).atStartOfDay(cairo).toInstant()), pageable);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_read:users')")
    public UserDetail get(@PathVariable UUID id) {
        return service.get(id);
    }

    @GetMapping("/{id}/avatar")
    @PreAuthorize("hasAuthority('PERM_read:users')")
    public org.springframework.http.ResponseEntity<byte[]> avatar(@PathVariable UUID id) {
        return ProfileController.image(avatars.get(id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_create:users')")
    public UserDetail create(@Valid @RequestBody CreateUser req) {
        return service.create(req);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_update:users')")
    public UserDetail update(@PathVariable UUID id, @Valid @RequestBody UpdateUser req) {
        return service.update(id, req);
    }

    @PutMapping("/{id}/status")
    @PreAuthorize("hasAuthority('PERM_activate:users')")
    public UserDetail changeStatus(@PathVariable UUID id, @Valid @RequestBody ChangeStatus req) {
        return service.changeStatus(id, req.status());
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_delete:users')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, Authentication auth) {
        service.delete(id, UUID.fromString(auth.getName()));
    }

    @PutMapping("/{id}/roles")
    @PreAuthorize("hasAuthority('PERM_associate:users:roles')")
    public UserDetail assignRoles(@PathVariable UUID id, @Valid @RequestBody AssignRoles req) {
        return service.assignRoles(id, req.role_ids());
    }

    @PutMapping("/{id}/permissions")
    @PreAuthorize("hasAuthority('PERM_associate:users:permissions')")
    public UserDetail assignPermissions(@PathVariable UUID id, @Valid @RequestBody AssignPermissions req) {
        return service.assignPermissions(id, req.permission_ids());
    }

    @PutMapping("/{id}/password")
    @PreAuthorize("hasAuthority('PERM_update:users')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setPassword(@PathVariable UUID id, @Valid @RequestBody SetPassword req) {
        service.setPassword(id, req.password());
    }
}
