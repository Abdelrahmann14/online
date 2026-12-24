package com.online.user;

import com.online.auth.dto.LoginResponse;
import com.online.user.dto.UserDetail;
import com.online.user.dto.UserRequests.ChangePassword;
import com.online.user.dto.UserRequests.UpdateProfile;
import jakarta.validation.Valid;
import com.online.user.entity.UserAvatar;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Self-service profile. Any authenticated user acts on their own row only. */
@RestController
@RequestMapping("/api/profile")
public class ProfileController {

    private final UserService service;
    private final AvatarService avatars;

    public ProfileController(UserService service, AvatarService avatars) {
        this.service = service;
        this.avatars = avatars;
    }

    @GetMapping
    public UserDetail me(@AuthenticationPrincipal String userId) {
        return service.get(UUID.fromString(userId));
    }

    @PutMapping
    public UserDetail update(@AuthenticationPrincipal String userId, @Valid @RequestBody UpdateProfile req) {
        return service.updateProfile(UUID.fromString(userId), req);
    }

    /** Every other device is signed out; the answer is a fresh session (same
     *  shape as login) that this device must switch to. */
    @PutMapping("/password")
    public LoginResponse changePassword(@AuthenticationPrincipal String userId, @Valid @RequestBody ChangePassword req) {
        return service.changeOwnPassword(UUID.fromString(userId), req);
    }

    /* Profile picture: set/removed here ONLY (never at signup or by staff). */

    @GetMapping("/avatar")
    public ResponseEntity<byte[]> avatar(@AuthenticationPrincipal String userId) {
        return image(avatars.get(UUID.fromString(userId)));
    }

    @PutMapping(value = "/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public java.util.Map<String, Long> setAvatar(@AuthenticationPrincipal String userId,
                                                 @RequestParam("file") MultipartFile file) {
        return java.util.Map.of("avatar_version", avatars.set(UUID.fromString(userId), file));
    }

    @DeleteMapping("/avatar")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeAvatar(@AuthenticationPrincipal String userId) {
        avatars.remove(UUID.fromString(userId));
    }

    static ResponseEntity<byte[]> image(UserAvatar a) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(a.getContentType()))
                .cacheControl(CacheControl.noCache().cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(a.getImage());
    }
}
