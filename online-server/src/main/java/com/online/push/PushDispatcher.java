package com.online.push;

import com.online.catalog.browse.CatalogDtos.NewLectures;
import com.online.catalog.browse.CatalogDtos.Notice;
import com.online.catalog.browse.NewLectureService;
import com.online.push.PushService.Message;
import com.online.video.feedback.FeedbackService;
import com.online.video.feedback.FeedbackService.QuestionAsked;
import com.online.video.feedback.FeedbackService.ReplyPosted;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

/**
 * What reaches a phone or a laptop: exactly what the platform's bells show.
 * <ul>
 *   <li>students - the teacher's reply to their question (as it is sent), and
 *       the bell's «جديد» notices (new course, lecture, offer, video, exam or
 *       file), checked every minute with the bell's own query
 *       ({@link NewLectureService#recent}) so a device never says anything the
 *       bell doesn't;</li>
 *   <li>staff with read:comments - a new student question (the sidebar badge).</li>
 * </ul>
 * Always after commit and off the request thread: a slow push service must
 * never hold up the request that raised the notice.
 */
@Slf4j
@Component
class PushDispatcher {

    /** More new things than this at once arrive as one summary instead. */
    private static final int MAX_SEPARATE = 1;

    private final PushService push;
    private final PushSubscriptionRepository subscriptions;
    private final NewLectureService notices;
    private final FeedbackService feedback;
    private final NamedParameterJdbcTemplate jdbc;

    /**
     * A small pool of its own: delivering one notice is an HTTPS call per device
     * to Google, Apple, Mozilla or Microsoft, each allowed seconds to answer,
     * and none of that may hold up a request or the scheduler. A full queue
     * drops the oldest waiting notice: the bell still holds it.
     */
    private final ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();

    /**
     * «جديد» goes to a whole grade at once, hundreds of devices or thousands, so
     * it has threads of its own and nothing is dropped from its queue: a reply
     * never waits behind it, and the next check waits until it is empty.
     */
    private final ThreadPoolTaskExecutor many = new ThreadPoolTaskExecutor();
    private final AtomicInteger waiting = new AtomicInteger();

    /** Newest publish/add time everybody was told of; nothing newer = nothing to do. */
    private volatile Instant lastChange;

    PushDispatcher(PushService push, PushSubscriptionRepository subscriptions, NewLectureService notices,
                   FeedbackService feedback, NamedParameterJdbcTemplate jdbc) {
        this.push = push;
        this.subscriptions = subscriptions;
        this.notices = notices;
        this.feedback = feedback;
        this.jdbc = jdbc;
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(4);
        executor.setQueueCapacity(500);
        executor.setThreadNamePrefix("device-push-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardOldestPolicy());
        executor.setWaitForTasksToCompleteOnShutdown(false);
        executor.initialize();
        many.setCorePoolSize(4);
        many.setThreadNamePrefix("device-news-");
        many.setWaitForTasksToCompleteOnShutdown(false);
        many.initialize();
    }

    @PreDestroy
    void stop() {
        executor.shutdown();
        many.shutdown();
    }

    /* ─────────────────────────── Teacher replied (student) ─────────────────────────── */

    @TransactionalEventListener
    public void onReply(ReplyPosted e) {
        if (push.enabled()) executor.execute(() -> safely(() -> reply(e.commentId())));
    }

    private void reply(UUID commentId) {
        // Same visibility as the bell: no reply the student can't open (the video or
        // its lecture hidden, or taken back from them), and none to a suspended one.
        List<Map<String, Object>> rows = jdbc.queryForList("""
                select c.student_id, c.body, c.video_item_id, coalesce(v.title, 'فيديو') as video_title,
                       l.id as lecture_id, u.first_name
                from video_comment c
                join app_user st on st.id = c.student_id and st.status = 'active'
                join lecture_item li on li.id = c.video_item_id and li.published_at is not null
                left join video v on v.lecture_item_id = c.video_item_id
                join lecture l on l.id = li.lecture_id and l.status = 'active'
                join course co on co.id = l.course_id and co.status = 'active'
                join enrollment e on e.user_id = c.student_id and e.lecture_id = l.id and e.status = 'active'
                left join app_user u on u.id = c.author_id
                where c.id = :id and c.from_staff""", new MapSqlParameterSource("id", commentId));
        if (rows.isEmpty()) return;
        Map<String, Object> r = rows.get(0);
        UUID student = (UUID) r.get("student_id");
        String videoTitle = (String) r.get("video_title");
        String who = r.get("first_name") == null ? "المدرس" : (String) r.get("first_name");
        push.send(student, new Message(
                who + " رد على سؤالك في «" + videoTitle + "»",
                (String) r.get("body"),
                "/user/lectures/" + r.get("lecture_id"),
                Map.of("questionsFor", Map.of("itemId", r.get("video_item_id").toString(), "title", videoTitle)),
                "reply:" + r.get("video_item_id"),
                studentUnread(student)));
    }

    /* ─────────────────────────── Student asked (staff) ─────────────────────────── */

    @TransactionalEventListener
    public void onQuestion(QuestionAsked e) {
        if (push.enabled()) executor.execute(() -> safely(() -> question(e.commentId())));
    }

    private void question(UUID commentId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                select c.student_id, c.body, c.video_item_id, coalesce(v.title, 'فيديو') as video_title,
                       u.first_name, u.second_name
                from video_comment c
                left join video v on v.lecture_item_id = c.video_item_id
                left join app_user u on u.id = c.student_id
                where c.id = :id and not c.from_staff""", new MapSqlParameterSource("id", commentId));
        if (rows.isEmpty()) return;
        Map<String, Object> r = rows.get(0);
        UUID student = (UUID) r.get("student_id");
        String name = ((r.get("first_name") == null ? "" : r.get("first_name")) + " "
                + (r.get("second_name") == null ? "" : r.get("second_name"))).strip();
        List<UUID> staff = subscriptions.subscribedStaff(student);
        if (staff.isEmpty()) return;
        Message m = new Message(
                "سؤال جديد" + (name.isEmpty() ? "" : " من " + name),
                "على «" + r.get("video_title") + "»: " + r.get("body"),
                "/admin/comments?t=" + student + ":" + r.get("video_item_id"), // that conversation, open
                null,
                "question:" + student + ":" + r.get("video_item_id"),
                feedback.unreadForStaff());
        staff.forEach(uid -> push.send(uid, m));
    }

    /* ─────────────────────────── The bell's «جديد» (students) ─────────────────────────── */

    /**
     * Every minute: when anything was published or added since the last look,
     * each subscribed device gets the bell's unread notices newer than what it
     * was already sent. The device's mark moves right before its own sending, so
     * a notice is sent at most once even if a push service is slow, and a restart
     * in the middle goes on with the devices that were still waiting.
     */
    @Scheduled(fixedDelay = 60_000, initialDelay = 45_000)
    public void notices() {
        if (!push.enabled() || waiting.get() > 0) return;
        try {
            Timestamp latest = jdbc.getJdbcTemplate().queryForObject("""
                    select greatest((select max(published_at) from course),
                                    (select max(published_at) from lecture),
                                    (select max(published_at) from offer),
                                    (select max(published_at) from lecture_item),
                                    (select max(created_at) from material))""", Timestamp.class);
            if (latest == null) return;
            Instant change = latest.toInstant();
            if (lastChange != null && !change.isAfter(lastChange)) return;
            lastChange = change;
            for (UUID user : subscriptions.subscribedStudents()) {
                try {
                    noticesFor(user);
                } catch (RuntimeException ex) {
                    // One student's trouble is not everybody's: go on, and look again in a minute.
                    again("Device notices for one student", ex);
                }
            }
        } catch (RuntimeException ex) {
            again("Device notices check", ex);
        }
    }

    private void again(String what, RuntimeException ex) {
        lastChange = null;
        log.warn("{} failed: {}", what, ex.getMessage());
    }

    /**
     * One student: the bell's query runs once for all their devices, and the
     * badge (which adds the replies query) only when some device has
     * something to be sent.
     */
    private void noticesFor(UUID user) {
        NewLectures recent = notices.recent(user);
        List<Notice> feed = recent.items();
        if (feed.isEmpty()) return;
        Instant newest = feed.stream().map(Notice::at).max(Comparator.naturalOrder()).orElseThrow();
        List<PushSubscription> devices = push.devices(user);
        Map<PushSubscription, List<Notice>> freshFor = new LinkedHashMap<>();
        for (PushSubscription device : devices) {
            freshFor.put(device, feed.stream()
                    .filter(n -> !n.read() && n.at().isAfter(device.getNoticesUntil()))
                    .toList());
        }
        long unread = freshFor.values().stream().anyMatch(f -> !f.isEmpty())
                ? recent.unread() + feedback.myReplies(user).unread()
                : 0;
        for (PushSubscription device : devices) {
            if (!newest.isAfter(device.getNoticesUntil())) continue;
            List<Notice> fresh = freshFor.get(device);
            if (fresh.isEmpty()) {
                subscriptions.advanceNotices(device.getId(), newest); // read in the bell already
                continue;
            }
            waiting.incrementAndGet();
            many.execute(() -> {
                try {
                    // 0 = another check got there first, or the device signed out meanwhile.
                    if (subscriptions.advanceNotices(device.getId(), newest) > 0) {
                        push.send(device, noticeMessage(fresh, unread));
                    }
                } catch (RuntimeException ex) {
                    again("A device notice", ex);
                } finally {
                    waiting.decrementAndGet();
                }
            });
        }
    }

    /** One notice as the bell words it (RepliesBell NoticeRow), or a summary of several. */
    static Message noticeMessage(List<Notice> fresh, long unread) {
        if (fresh.size() > MAX_SEPARATE) {
            String titles = fresh.stream().limit(3).map(n -> "«" + n.title() + "»").collect(Collectors.joining("، "));
            return new Message(count(fresh.size()), titles + (fresh.size() > 3 ? "…" : ""),
                    "/user", null, "notices", unread);
        }
        Notice n = fresh.get(0);
        String tag = "notice:" + n.kind() + ":" + n.id();
        return switch (n.kind()) {
            case "course" -> new Message("كورس جديد", "«" + n.title() + "»", "/user/courses/" + n.id(), null, tag, unread);
            case "offer" -> new Message("عرض جديد", "«" + n.title() + "»", "/user/offers", null, tag, unread);
            case "item" -> new Message(
                    switch (n.item_type() == null ? "video" : n.item_type()) {
                        case "exam" -> "امتحان جديد";
                        case "file" -> "ملف جديد";
                        default -> "فيديو جديد";
                    },
                    "«" + n.title() + "» في محاضرة " + n.lecture_name(),
                    "/user/lectures/" + n.lecture_id(), null, tag, unread);
            default -> new Message("محاضرة جديدة", "«" + n.title() + "» في كورس " + n.course_name(),
                    n.enrolled() || isFree(n.price()) ? "/user/lectures/" + n.id() : "/user/courses/" + n.course_id(),
                    null, tag, unread);
        };
    }

    /** «عنصران جديدان» / «3 عناصر جديدة» / «11 عنصرًا جديدًا» / «100 عنصر جديد». */
    static String count(int n) {
        if (n == 1) return "عنصر جديد";
        if (n == 2) return "عنصران جديدان";
        int r = n % 100;
        if (r >= 3 && r <= 10) return n + " عناصر جديدة";
        if (r >= 11) return n + " عنصرًا جديدًا";
        return n + " عنصر جديد";
    }

    private static boolean isFree(BigDecimal price) {
        return price != null && price.signum() <= 0;
    }

    /** The student bell's badge: unread replies plus unread «جديد». */
    private long studentUnread(UUID student) {
        return feedback.myReplies(student).unread() + notices.recent(student).unread();
    }

    private static void safely(Runnable job) {
        try {
            job.run();
        } catch (RuntimeException ex) {
            log.warn("Device notification failed: {}", ex.getMessage());
        }
    }
}
