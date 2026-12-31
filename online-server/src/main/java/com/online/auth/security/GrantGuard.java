package com.online.auth.security;

import com.online.common.exception.BusinessRuleException;
import com.online.rbac.entity.Permission;
import com.online.rbac.entity.Role;
import com.online.user.entity.AppUser;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Anti-escalation rules for staff who manage accounts and roles. Only a
 * SUPER_ADMIN may touch a SUPER_ADMIN account, hand out the SUPER_ADMIN role,
 * grant a permission the caller does not hold, or manage an account that holds
 * one. Caller = the current request's authentication (DB-resolved authorities,
 * see PermissionService).
 */
@Component
public class GrantGuard {

    public static final String SUPER_ADMIN = "SUPER_ADMIN";

    public boolean callerIsSuperAdmin() {
        return callerAuthorities().contains("ROLE_" + SUPER_ADMIN);
    }

    /**
     * Editing, suspending, deleting, re-roling or resetting the password of an
     * account. A SUPER_ADMIN may manage anyone; nobody else may manage a
     * SUPER_ADMIN. Otherwise the caller must hold every permission the target
     * has (through roles and direct grants): a reset password is a sign-in as
     * the target, so managing a stronger account would be an escalation. A
     * caller always passes on their own account.
     */
    public void checkCanManage(AppUser target) {
        if (callerIsSuperAdmin()) return;
        if (isSuperAdmin(target)) {
            throw forbidden("لا يمكنك تعديل هذا الحساب");
        }
        if (target.getId() != null && target.getId().toString().equals(callerId())) return;
        Set<String> held = callerAuthorities();
        for (String code : permissionCodes(target)) {
            if (!held.contains("PERM_" + code)) {
                throw forbidden("لا يمكنك إدارة حساب لديه صلاحيات ليست لديك");
            }
        }
    }

    /** Roles being newly granted: no SUPER_ADMIN, no permission the caller lacks. */
    public void checkCanGrantRoles(Collection<Role> added) {
        if (added.isEmpty() || callerIsSuperAdmin()) return;
        Set<String> held = callerAuthorities();
        for (Role r : added) {
            if (SUPER_ADMIN.equals(r.getName())) {
                throw forbidden("لا يمكنك منح دور المدير العام");
            }
            for (Permission p : r.getPermissions()) {
                if (!held.contains("PERM_" + p.getCode())) {
                    throw forbidden("لا يمكنك منح صلاحية ليست لديك");
                }
            }
        }
    }

    /** Permissions being newly granted (directly or into a role) must all be held by the caller. */
    public void checkCanGrantPermissions(Collection<Permission> added) {
        if (added.isEmpty() || callerIsSuperAdmin()) return;
        Set<String> held = callerAuthorities();
        for (Permission p : added) {
            if (!held.contains("PERM_" + p.getCode())) {
                throw forbidden("لا يمكنك منح صلاحية ليست لديك");
            }
        }
    }

    /**
     * Peer protection: an account that holds one of the caller's own staff
     * roles (e.g. two ADMINs) cannot be deleted, deactivated, stripped of roles
     * or permissions, or have its password reset by the caller. Only a
     * SUPER_ADMIN may do that. STUDENT is not a staff role and never counts.
     */
    public void checkNotPeer(AppUser target) {
        if (callerIsSuperAdmin()) return;
        if (target.getId() != null && target.getId().toString().equals(callerId())) return;
        Set<String> mine = callerRoles();
        for (Role r : target.getRoles()) {
            if (!STUDENT.equals(r.getName()) && mine.contains(r.getName())) {
                throw forbidden("لا يمكنك تنفيذ هذا على حساب له نفس دورك («" + r.getName()
                        + "»). هذا متاح للمدير العام فقط");
            }
        }
    }

    /** Whether the caller holds the permission (SUPER_ADMIN holds everything). */
    public boolean callerHas(String permissionCode) {
        return callerIsSuperAdmin() || callerAuthorities().contains("PERM_" + permissionCode);
    }

    /**
     * Reducing or deleting a role: the caller must hold every permission the
     * role has, so nobody can take away powers stronger than their own. Nor
     * one's own staff role: that would strip every colleague holding it, which
     * {@link #checkNotPeer} forbids one account at a time.
     */
    public void checkCanReduceRole(Role role) {
        if (callerIsSuperAdmin()) return;
        if (!STUDENT.equals(role.getName()) && callerRoles().contains(role.getName())) {
            throw forbidden("لا يمكنك تقليل أو حذف دور هو دورك. هذا متاح للمدير العام فقط");
        }
        Set<String> held = callerAuthorities();
        for (Permission p : role.getPermissions()) {
            if (!held.contains("PERM_" + p.getCode())) {
                throw forbidden("لا يمكنك تقليل أو حذف دور فيه صلاحيات ليست لديك");
            }
        }
    }

    /** The caller's id as a UUID, or null. */
    public java.util.UUID callerUuid() {
        String id = callerId();
        try {
            return id == null ? null : java.util.UUID.fromString(id);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private Set<String> callerRoles() {
        return callerAuthorities().stream().filter(a -> a.startsWith("ROLE_"))
                .map(a -> a.substring(5)).collect(Collectors.toSet());
    }

    public static final String STUDENT = "STUDENT";

    /** No staff role and no permission of their own (the web app's «isAdmin», reversed). */
    public static boolean isStudentOnly(AppUser u) {
        return u.getDirectPermissions().isEmpty()
                && u.getRoles().stream().allMatch(r -> STUDENT.equals(r.getName()));
    }

    public static boolean isSuperAdmin(AppUser u) {
        return u.getRoles().stream().anyMatch(r -> SUPER_ADMIN.equals(r.getName()));
    }

    /** Every permission code the account holds, through its roles and direct grants. */
    static Set<String> permissionCodes(AppUser u) {
        Set<String> codes = new HashSet<>();
        u.getRoles().forEach(r -> r.getPermissions().forEach(p -> codes.add(p.getCode())));
        u.getDirectPermissions().forEach(p -> codes.add(p.getCode()));
        return codes;
    }

    private Set<String> callerAuthorities() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) return Set.of();
        return auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).collect(Collectors.toSet());
    }

    /** The caller's user id (the JWT filter's principal), or null. */
    private String callerId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null || !auth.isAuthenticated() ? null : auth.getName();
    }

    private static BusinessRuleException forbidden(String msg) {
        return new BusinessRuleException(HttpStatus.FORBIDDEN, msg);
    }
}
