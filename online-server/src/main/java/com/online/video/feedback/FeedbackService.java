package com.online.video.feedback;

import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.enrollment.EnrollmentRepository;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import com.online.video.feedback.FeedbackDtos.Comment;
import com.online.video.feedback.FeedbackDtos.CommentRequest;
import com.online.video.feedback.FeedbackDtos.MyReplies;
import com.online.video.feedback.FeedbackDtos.MyReply;
import com.online.video.feedback.FeedbackDtos.Note;
import com.online.video.feedback.FeedbackDtos.NoteRequest;
import com.online.video.feedback.FeedbackDtos.Thread;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * A student's notes under a video, and their private question thread with the
 * staff. Everything a student touches is scoped to their own user id: one
 * student can never read another student's notes or thread.
 */
@Service
public class FeedbackService {

    private static final int MAX_NOTES_PER_VIDEO = 300;
    private static final int MAX_MESSAGES_PER_THREAD = 200;

    private final VideoNoteRepository notes;
    private final VideoCommentRepository comments;
    private final LectureItemRepository items;
    private final EnrollmentRepository enrollments;
    private final UserRepository users;
    private final NamedParameterJdbcTemplate jdbc;
    private final ApplicationEventPublisher events;

    public FeedbackService(VideoNoteRepository notes, VideoCommentRepository comments, LectureItemRepository items,
                           EnrollmentRepository enrollments, UserRepository users, NamedParameterJdbcTemplate jdbc,
                           ApplicationEventPublisher events) {
        this.notes = notes;
        this.comments = comments;
        this.items = items;
        this.enrollments = enrollments;
        this.users = users;
        this.jdbc = jdbc;
        this.events = events;
    }

    /** A student asked on a video: the staff's devices hear of it (com.online.push). */
    public record QuestionAsked(UUID commentId) {}

    /** The staff answered a student: that student's devices hear of it (com.online.push). */
    public record ReplyPosted(UUID commentId) {}

    /* ─────────────────────────── Notes (student) ─────────────────────────── */

    @Transactional(readOnly = true)
    public List<Note> listNotes(UUID userId, UUID lectureId, UUID itemId) {
        requireBoughtVideo(userId, lectureId, itemId);
        return notes.findByUserIdAndVideoItemIdOrderByCreatedAtAsc(userId, itemId).stream().map(FeedbackService::toNote).toList();
    }

    @Transactional
    public Note addNote(UUID userId, UUID lectureId, UUID itemId, NoteRequest req) {
        requireBoughtVideo(userId, lectureId, itemId);
        if (notes.countByUserIdAndVideoItemId(userId, itemId) >= MAX_NOTES_PER_VIDEO) {
            throw new BusinessRuleException("وصلت إلى الحد الأقصى من الملاحظات على هذا الفيديو");
        }
        VideoNote n = new VideoNote();
        n.setUserId(userId);
        n.setVideoItemId(itemId);
        n.setBody(req.body().strip());
        n.setAtSeconds(req.at_seconds());
        return toNote(notes.save(n));
    }

    @Transactional
    public Note updateNote(UUID userId, UUID noteId, NoteRequest req) {
        VideoNote n = ownNote(userId, noteId);
        n.setBody(req.body().strip());
        n.setUpdatedAt(Instant.now());
        return toNote(n);
    }

    @Transactional
    public void deleteNote(UUID userId, UUID noteId) {
        notes.delete(ownNote(userId, noteId));
    }

    private VideoNote ownNote(UUID userId, UUID noteId) {
        // Someone else's note answers exactly like a missing one.
        return notes.findById(noteId)
                .filter(n -> n.getUserId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("الملاحظة غير موجودة"));
    }

    private static Note toNote(VideoNote n) {
        return new Note(n.getId(), n.getBody(), n.getAtSeconds(), n.getCreatedAt(), n.getUpdatedAt());
    }

    /* ─────────────────────────── Thread (student) ─────────────────────────── */

    /** The student's own thread on this video. Opening it marks staff replies read. */
    @Transactional
    public List<Comment> myThread(UUID userId, UUID lectureId, UUID itemId) {
        requireBoughtVideo(userId, lectureId, itemId);
        comments.markReadByStudent(userId, itemId, Instant.now());
        return thread(userId, itemId);
    }

    @Transactional
    public Comment ask(UUID userId, UUID lectureId, UUID itemId, CommentRequest req) {
        requireBoughtVideo(userId, lectureId, itemId);
        if (comments.countByStudentIdAndVideoItemIdAndFromStaffFalse(userId, itemId) >= MAX_MESSAGES_PER_THREAD) {
            throw new BusinessRuleException("وصلت إلى الحد الأقصى من الرسائل على هذا الفيديو");
        }
        VideoComment c = new VideoComment();
        c.setStudentId(userId);
        c.setVideoItemId(itemId);
        c.setAuthorId(userId);
        c.setFromStaff(false);
        c.setBody(req.body().strip());
        c.setAtSeconds(req.at_seconds());
        c.setStudentReadAt(Instant.now());
        comments.save(c);
        events.publishEvent(new QuestionAsked(c.getId()));
        AppUser me = users.findById(userId).orElse(null);
        return new Comment(c.getId(), false, userId, nameOf(me), avatarOf(me), c.getBody(), c.getAtSeconds(), c.getCreatedAt());
    }

    /* ─────────────────────────── Inbox (staff) ─────────────────────────── */

    @Transactional(readOnly = true)
    public long unreadForStaff() {
        return comments.countByFromStaffFalseAndStaffReadAtIsNull();
    }

    /**
     * Threads, unread first then newest, one page at a time. "waiting" keeps
     * only those whose last word is the student's; q searches the student's
     * name / phone, the video, lecture and course names.
     */
    @Transactional(readOnly = true)
    public org.springframework.data.domain.Page<Thread> threads(String filter, String q,
                                                               org.springframework.data.domain.Pageable page) {
        String from = """
                from (select student_id, video_item_id, max(created_at) as last_at, count(*) as total,
                             count(*) filter (where not from_staff and staff_read_at is null) as unread
                      from video_comment group by student_id, video_item_id) t
                join lateral (select c.body, c.from_staff from video_comment c
                              where c.student_id = t.student_id and c.video_item_id = t.video_item_id
                              order by c.created_at desc limit 1) lm on true
                join app_user u on u.id = t.student_id
                join lecture_item li on li.id = t.video_item_id
                left join video v on v.lecture_item_id = t.video_item_id
                join lecture l on l.id = li.lecture_id
                join course co on co.id = l.course_id
                where (:filter <> 'waiting' or lm.from_staff = false)
                  and (:q = '' or (coalesce(u.first_name, '') || ' ' || coalesce(u.second_name, '')) ilike :like
                       or u.phone ilike :like or v.title ilike :like or l.name ilike :like or co.name ilike :like)
                """;
        String term = q == null ? "" : q.strip();
        MapSqlParameterSource p = new MapSqlParameterSource("filter", "waiting".equals(filter) ? "waiting" : "all")
                .addValue("q", term).addValue("like", "%" + term + "%")
                .addValue("limit", page.getPageSize()).addValue("offset", page.getOffset());
        Long total = jdbc.queryForObject("select count(*) " + from, p, Long.class);
        String sql = """
                select t.student_id, t.video_item_id, t.last_at, t.unread, t.total,
                       lm.body as last_body, lm.from_staff as last_from_staff,
                       u.first_name, u.second_name, u.phone,
                       coalesce(v.title, 'فيديو') as video_title,
                       l.id as lecture_id, l.name as lecture_name, co.name as course_name
                """ + from + """
                order by (t.unread > 0) desc, t.last_at desc, t.student_id, t.video_item_id
                limit :limit offset :offset""";
        List<Thread> rows = jdbc.query(sql, p,
                (rs, i) -> new Thread(
                        rs.getObject("student_id", UUID.class),
                        (rs.getString("first_name") + " " + rs.getString("second_name")).strip(),
                        rs.getString("phone"),
                        rs.getObject("video_item_id", UUID.class),
                        rs.getString("video_title"),
                        rs.getObject("lecture_id", UUID.class),
                        rs.getString("lecture_name"),
                        rs.getString("course_name"),
                        rs.getString("last_body"),
                        rs.getBoolean("last_from_staff"),
                        rs.getObject("last_at", Timestamp.class).toInstant(),
                        rs.getLong("unread"),
                        rs.getLong("total")));
        return new org.springframework.data.domain.PageImpl<>(rows, page, total == null ? 0 : total);
    }

    /** A student's thread as the staff sees it. Opening it clears its unread badge. */
    @Transactional
    public List<Comment> staffThread(UUID studentId, UUID itemId) {
        List<Comment> list = thread(studentId, itemId);
        if (list.isEmpty()) throw new ResourceNotFoundException("المحادثة غير موجودة");
        comments.markReadByStaff(studentId, itemId, Instant.now());
        return list;
    }

    @Transactional
    public Comment reply(UUID staffId, UUID studentId, UUID itemId, CommentRequest req) {
        if (comments.countByStudentIdAndVideoItemId(studentId, itemId) == 0) {
            throw new ResourceNotFoundException("المحادثة غير موجودة");
        }
        Instant now = Instant.now();
        // Answering means the staff read the questions above it.
        comments.markReadByStaff(studentId, itemId, now);
        VideoComment c = new VideoComment();
        c.setStudentId(studentId);
        c.setVideoItemId(itemId);
        c.setAuthorId(staffId);
        c.setFromStaff(true);
        c.setBody(req.body().strip());
        c.setAtSeconds(req.at_seconds());
        c.setStaffReadAt(now);
        comments.save(c);
        events.publishEvent(new ReplyPosted(c.getId()));
        AppUser staff = users.findById(staffId).orElse(null);
        return new Comment(c.getId(), true, staffId, nameOf(staff), avatarOf(staff), c.getBody(), c.getAtSeconds(), c.getCreatedAt());
    }

    /* ─────────────────────────── Helpers ─────────────────────────── */

    private List<Comment> thread(UUID studentId, UUID itemId) {
        List<VideoComment> rows = comments.findByStudentIdAndVideoItemIdOrderByCreatedAtAsc(studentId, itemId);
        List<UUID> authorIds = rows.stream().map(VideoComment::getAuthorId).filter(Objects::nonNull).distinct().toList();
        Map<UUID, AppUser> people = users.findAllById(authorIds).stream()
                .collect(Collectors.toMap(AppUser::getId, Function.identity()));
        return rows.stream().map(c -> {
            AppUser a = people.get(c.getAuthorId());
            return new Comment(c.getId(), c.isFromStaff(), c.getAuthorId(), nameOf(a), avatarOf(a),
                    c.getBody(), c.getAtSeconds(), c.getCreatedAt());
        }).toList();
    }

    /* ─────────────────────────── Bell (student) ─────────────────────────── */

    /** The latest staff replies to this student, newest first, with the unread count. */
    @Transactional(readOnly = true)
    public MyReplies myReplies(UUID studentId) {
        String sql = """
                select c.id, c.body, c.created_at, c.student_read_at, c.author_id, c.video_item_id,
                       coalesce(v.title, 'فيديو') as video_title, l.id as lecture_id, l.name as lecture_name,
                       u.first_name, u.second_name, u.avatar_updated_at
                from video_comment c
                join lecture_item li on li.id = c.video_item_id
                left join video v on v.lecture_item_id = c.video_item_id
                join lecture l on l.id = li.lecture_id and l.status = 'active'
                join course co on co.id = l.course_id and co.status = 'active'
                left join app_user u on u.id = c.author_id
                where c.student_id = :sid and c.from_staff
                order by c.created_at desc
                limit 30""";
        List<MyReply> items = jdbc.query(sql, new MapSqlParameterSource("sid", studentId), (rs, i) -> {
            Timestamp av = rs.getTimestamp("avatar_updated_at");
            String first = rs.getString("first_name");
            return new MyReply(
                    rs.getObject("id", UUID.class),
                    rs.getObject("lecture_id", UUID.class),
                    rs.getString("lecture_name"),
                    rs.getObject("video_item_id", UUID.class),
                    rs.getString("video_title"),
                    rs.getObject("author_id", UUID.class),
                    first == null ? "فريق المنصة" : (first + " " + rs.getString("second_name")).strip(),
                    av == null ? null : av.toInstant().toEpochMilli(),
                    rs.getString("body"),
                    rs.getTimestamp("created_at").toInstant(),
                    rs.getTimestamp("student_read_at") != null);
        });
        // Same visibility as the list: replies under a hidden lecture or course don't count.
        Long unread = jdbc.queryForObject("""
                select count(*)
                from video_comment c
                join lecture_item li on li.id = c.video_item_id
                join lecture l on l.id = li.lecture_id and l.status = 'active'
                join course co on co.id = l.course_id and co.status = 'active'
                where c.student_id = :sid and c.from_staff and c.student_read_at is null""",
                new MapSqlParameterSource("sid", studentId), Long.class);
        return new MyReplies(unread == null ? 0 : unread, items);
    }

    @Transactional
    public void markAllRepliesRead(UUID studentId) {
        comments.markAllReadByStudent(studentId, Instant.now());
    }

    /**
     * A chat picture: your own, a staff member who answered you, or (staff with
     * read:comments) anyone who wrote in a thread. Anything else looks missing.
     */
    @Transactional(readOnly = true)
    public boolean canSeeAvatar(UUID viewerId, boolean viewerIsStaff, UUID targetId) {
        if (viewerId.equals(targetId)) return true;
        if (viewerIsStaff) return comments.existsByAuthorId(targetId);
        return comments.existsByStudentIdAndAuthorIdAndFromStaffTrue(viewerId, targetId);
    }

    private static Long avatarOf(AppUser u) {
        return u == null || u.getAvatarUpdatedAt() == null ? null : u.getAvatarUpdatedAt().toEpochMilli();
    }

    private static String nameOf(AppUser u) {
        return u == null ? "فريق المنصة" : (u.getFirstName() + " " + u.getSecondName()).strip();
    }

    /** The item is a video of this lecture, and the student bought the lecture. */
    private void requireBoughtVideo(UUID userId, UUID lectureId, UUID itemId) {
        LectureItem item = items.findById(itemId)
                .orElseThrow(() -> new ResourceNotFoundException("العنصر غير موجود"));
        if (!item.getLectureId().equals(lectureId) || !"video".equals(item.getType())) {
            throw new BusinessRuleException("عنصر غير صالح");
        }
        if (!item.isPublished()) {
            throw new ResourceNotFoundException("العنصر غير موجود");
        }
        if (!enrollments.existsByUserIdAndLectureIdAndStatus(userId, lectureId, "active")) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "اشترِ الحصة أولًا");
        }
    }
}
