package com.online.user.entity;

import com.online.common.entity.BaseEntity;
import com.online.rbac.entity.Permission;
import com.online.rbac.entity.Role;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.HashSet;
import java.util.Set;

/**
 * Unified member row for students AND staff (admin privilege is just a role on a
 * member). A student = a user with the STUDENT role and no staff role.
 */
@Getter
@Setter
@Entity
@Table(name = "app_user")
public class AppUser extends BaseEntity {

    @Column(name = "first_name", nullable = false)
    private String firstName;

    @Column(name = "second_name", nullable = false)
    private String secondName;

    @Column(nullable = false)
    private String email;

    private String phone;

    private String gender;

    @Column(name = "grade_id")
    private java.util.UUID gradeId;

    /** active | inactive (suspended) | pending (signup waiting for staff) | rejected (V40).
     *  Only an active account signs in. */
    @Column(nullable = false)
    private String status = "active";

    /** When {@link #phone} answered with the code sent to it on WhatsApp; null = never. */
    @Column(name = "phone_verified_at")
    private java.time.Instant phoneVerifiedAt;

    @Column(name = "password_hash")
    private String passwordHash;

    /** 'admin' = created by staff, 'self' = public signup. */
    @Column(name = "signup_source", nullable = false)
    private String signupSource = "admin";

    /** When the profile picture last changed; null = no picture. */
    @Column(name = "avatar_updated_at")
    private java.time.Instant avatarUpdatedAt;

    /** Tokens issued before this instant (whole seconds) are refused (V32).
     *  Moved to "now" on every password change; null = all tokens valid. */
    @Column(name = "sessions_valid_after")
    private java.time.Instant sessionsValidAfter;

    /** Assigned by the DB sequence on insert (V9); read-only here. */
    @Column(name = "user_no", insertable = false, updatable = false)
    private Long userNo;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "user_role",
            joinColumns = @JoinColumn(name = "user_id"),
            inverseJoinColumns = @JoinColumn(name = "role_id"))
    private Set<Role> roles = new HashSet<>();

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "user_permission",
            joinColumns = @JoinColumn(name = "user_id"),
            inverseJoinColumns = @JoinColumn(name = "permission_id"))
    private Set<Permission> directPermissions = new HashSet<>();

    public Long getUserNo() {
        return userNo;
    }
}
