package com.online.video.feedback;

import com.online.video.feedback.FeedbackDtos.Comment;
import com.online.video.feedback.FeedbackDtos.CommentRequest;
import com.online.video.feedback.FeedbackDtos.MyReplies;
import com.online.video.feedback.FeedbackDtos.Note;
import com.online.video.feedback.FeedbackDtos.NoteRequest;
import com.online.video.feedback.FeedbackDtos.Thread;
import com.online.video.feedback.FeedbackDtos.UnreadCount;
import jakarta.validation.Valid;
import com.online.common.exception.ResourceNotFoundException;
import com.online.user.AvatarService;
import com.online.user.entity.UserAvatar;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Notes + private questions under a video (student), and the staff inbox. */
@RestController
@RequestMapping("/api")
public class FeedbackController {

    private final FeedbackService service;
    private final AvatarService avatars;

    public FeedbackController(FeedbackService service, AvatarService avatars) {
        this.service = service;
        this.avatars = avatars;
    }

    /* ── Student: own notes ── */

    @GetMapping("/lectures/{lectureId}/items/{itemId}/notes")
    public List<Note> notes(@AuthenticationPrincipal String userId, @PathVariable UUID lectureId, @PathVariable UUID itemId) {
        return service.listNotes(UUID.fromString(userId), lectureId, itemId);
    }

    @PostMapping("/lectures/{lectureId}/items/{itemId}/notes")
    @ResponseStatus(HttpStatus.CREATED)
    public Note addNote(@AuthenticationPrincipal String userId, @PathVariable UUID lectureId, @PathVariable UUID itemId,
                        @Valid @RequestBody NoteRequest req) {
        return service.addNote(UUID.fromString(userId), lectureId, itemId, req);
    }

    @PatchMapping("/notes/{noteId}")
    public Note updateNote(@AuthenticationPrincipal String userId, @PathVariable UUID noteId, @Valid @RequestBody NoteRequest req) {
        return service.updateNote(UUID.fromString(userId), noteId, req);
    }

    @DeleteMapping("/notes/{noteId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteNote(@AuthenticationPrincipal String userId, @PathVariable UUID noteId) {
        service.deleteNote(UUID.fromString(userId), noteId);
    }

    /* ── Student: own thread with the staff ── */

    @GetMapping("/lectures/{lectureId}/items/{itemId}/comments")
    public List<Comment> myThread(@AuthenticationPrincipal String userId, @PathVariable UUID lectureId, @PathVariable UUID itemId) {
        return service.myThread(UUID.fromString(userId), lectureId, itemId);
    }

    @PostMapping("/lectures/{lectureId}/items/{itemId}/comments")
    @ResponseStatus(HttpStatus.CREATED)
    public Comment ask(@AuthenticationPrincipal String userId, @PathVariable UUID lectureId, @PathVariable UUID itemId,
                       @Valid @RequestBody CommentRequest req) {
        return service.ask(UUID.fromString(userId), lectureId, itemId, req);
    }

    /* ── Student: header bell (staff replies) ── */

    @GetMapping("/comments/my-replies")
    public MyReplies myReplies(@AuthenticationPrincipal String userId) {
        return service.myReplies(UUID.fromString(userId));
    }

    /** {@code until}: the newest reply the student was shown; one that came after it stays unread. */
    @PostMapping("/comments/my-replies/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void readAll(@AuthenticationPrincipal String userId, @RequestParam(required = false) Instant until) {
        service.markAllRepliesRead(UUID.fromString(userId), until);
    }

    /** A chat participant's picture (see FeedbackService.canSeeAvatar for who may see whom). */
    @GetMapping("/comments/avatar/{userId}")
    public ResponseEntity<byte[]> avatar(Authentication auth, @PathVariable UUID userId) {
        boolean staff = auth.getAuthorities().stream().anyMatch(a -> "PERM_read:comments".equals(a.getAuthority()));
        if (!service.canSeeAvatar(UUID.fromString((String) auth.getPrincipal()), staff, userId)) {
            throw new ResourceNotFoundException("لا توجد صورة");
        }
        UserAvatar a = avatars.get(userId);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(a.getContentType()))
                .cacheControl(CacheControl.noCache().cachePrivate())
                .eTag("\"" + a.getUpdatedAt().toEpochMilli() + "\"") // an unchanged picture is not sent again
                .header("X-Content-Type-Options", "nosniff")
                .body(a.getImage());
    }

    /* ── Staff inbox ── */

    @GetMapping("/comments/unread-count")
    @PreAuthorize("hasAuthority('PERM_read:comments')")
    public UnreadCount unread() {
        return new UnreadCount(service.unreadForStaff());
    }

    @GetMapping("/comments/threads")
    @PreAuthorize("hasAuthority('PERM_read:comments')")
    public org.springframework.data.domain.Page<Thread> threads(
            @RequestParam(defaultValue = "all") String filter,
            @RequestParam(required = false) String q,
            @org.springframework.data.web.PageableDefault(size = 30) org.springframework.data.domain.Pageable pageable) {
        return service.threads(filter, q, pageable);
    }

    @GetMapping("/comments/threads/{studentId}/{itemId}")
    @PreAuthorize("hasAuthority('PERM_read:comments')")
    public List<Comment> thread(@PathVariable UUID studentId, @PathVariable UUID itemId) {
        return service.staffThread(studentId, itemId);
    }

    /** The thread's line in the inbox, for opening one that is not on the page being shown. */
    @GetMapping("/comments/threads/{studentId}/{itemId}/summary")
    @PreAuthorize("hasAuthority('PERM_read:comments')")
    public Thread threadSummary(@PathVariable UUID studentId, @PathVariable UUID itemId) {
        return service.threadSummary(studentId, itemId);
    }

    @PostMapping("/comments/threads/{studentId}/{itemId}")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_reply:comments')")
    public Comment reply(@AuthenticationPrincipal String userId, @PathVariable UUID studentId, @PathVariable UUID itemId,
                         @Valid @RequestBody CommentRequest req) {
        return service.reply(UUID.fromString(userId), studentId, itemId, req);
    }
}
