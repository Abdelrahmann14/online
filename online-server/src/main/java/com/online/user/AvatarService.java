package com.online.user;

import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import com.online.user.entity.AppUser;
import com.online.user.entity.UserAvatar;
import com.online.user.repository.UserAvatarRepository;
import com.online.user.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.UUID;

/** Profile pictures. Only the owner sets or removes theirs (profile page);
 *  staff with read:users may view any. Stored as sanitized 256px JPEG. */
@Service
public class AvatarService {

    private static final int SIZE = 256;

    private final UserRepository users;
    private final UserAvatarRepository avatars;
    private final ImageSanitizer sanitizer;
    private final TransactionTemplate tx;

    public AvatarService(UserRepository users, UserAvatarRepository avatars, ImageSanitizer sanitizer,
                         PlatformTransactionManager txManager) {
        this.tx = new TransactionTemplate(txManager);
        this.users = users;
        this.avatars = avatars;
        this.sanitizer = sanitizer;
    }

    /** Returns the new version (epoch ms). */
    public long set(UUID userId, MultipartFile file) {
        // Before the transaction: pictures wait their turn, and must not hold a database connection meanwhile.
        byte[] jpeg = sanitizer.toJpeg(file, SIZE, SIZE);
        return tx.execute(s -> store(userId, jpeg));
    }

    private long store(UUID userId, byte[] jpeg) {
        AppUser u = users.findById(userId).orElseThrow(() -> new ResourceNotFoundException("المستخدم غير موجود"));
        Instant now = Instant.now();
        UserAvatar a = avatars.findById(userId).orElseGet(() -> {
            UserAvatar fresh = new UserAvatar();
            fresh.setUserId(userId);
            return fresh;
        });
        a.setImage(jpeg);
        a.setContentType("image/jpeg");
        a.setUpdatedAt(now);
        avatars.save(a);
        u.setAvatarUpdatedAt(now);
        users.save(u);
        return now.toEpochMilli();
    }

    @Transactional
    public void remove(UUID userId) {
        avatars.findById(userId).ifPresent(avatars::delete);
        users.findById(userId).ifPresent(u -> {
            u.setAvatarUpdatedAt(null);
            users.save(u);
        });
    }

    @Transactional(readOnly = true)
    public UserAvatar get(UUID userId) {
        return avatars.findById(userId).orElseThrow(() -> new ResourceNotFoundException("لا توجد صورة"));
    }
}
