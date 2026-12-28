package com.online.video;

import com.online.catalog.item.ItemSequence;
import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.catalog.item.Video;
import com.online.catalog.item.VideoRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.enrollment.EnrollmentRepository;
import com.online.user.repository.UserRepository;
import com.online.video.VideoDtos.PlayGrant;
import com.online.video.provider.VideoProvider;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class VideoService {

    /** A reload within this window reuses the last view instead of counting again. */
    private static final Duration IDEMPOTENCY_WINDOW = Duration.ofSeconds(90);

    /**
     * A video counts as watched only once this part of its length has passed
     * since the student first opened it. Half is the least a whole viewing takes
     * (the player's fastest is 2x); half of that again leaves room for skipping
     * what they know. It stops a jump straight to the end from counting.
     */
    private static final double LEAST_WATCHED = 0.25;

    private final VideoViewRepository views;
    private final VideoCompletionRepository completions;
    private final VideoRepository videos;
    private final LectureItemRepository items;
    private final EnrollmentRepository enrollments;
    private final Map<String, VideoProvider> providers;
    private final ItemSequence sequence;
    private final UserRepository users;
    private final NamedParameterJdbcTemplate jdbc;

    public VideoService(VideoViewRepository views, VideoCompletionRepository completions,
                        VideoRepository videos, LectureItemRepository items,
                        EnrollmentRepository enrollments, List<VideoProvider> providerList,
                        ItemSequence sequence, UserRepository users, NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.sequence = sequence;
        this.users = users;
        this.views = views;
        this.completions = completions;
        this.videos = videos;
        this.items = items;
        this.enrollments = enrollments;
        this.providers = providerList.stream().collect(Collectors.toMap(VideoProvider::key, Function.identity()));
    }

    @Transactional
    public PlayGrant playGrant(UUID userId, UUID lectureId, UUID itemId) {
        LectureItem item = requireVideoItem(lectureId, itemId);
        Video video = videos.findById(itemId)
                .orElseThrow(() -> new ResourceNotFoundException("الفيديو غير موجود"));

        requireEnrolled(userId, lectureId);
        // Checked before a view is counted, so a blocked try costs nothing.
        sequence.requireOpen(userId, item);

        // Serialize grants of the same user+video (parallel requests / tabs) so the
        // count-then-insert below cannot overshoot max_views. Released at commit.
        lockUserItem(userId, itemId);

        long count = views.countByUserIdAndVideoItemId(userId, itemId);

        // Idempotency: a reload within the window does not count as a new view.
        boolean withinWindow = views.findTopByUserIdAndVideoItemIdOrderByViewedAtDesc(userId, itemId)
                .map(v -> v.getViewedAt().isAfter(Instant.now().minus(IDEMPOTENCY_WINDOW)))
                .orElse(false);

        if (!withinWindow) {
            Integer max = video.getMaxViews();
            if (max != null && count >= max) {
                throw new BusinessRuleException(HttpStatus.FORBIDDEN,
                        "لقد استنفدت عدد مرات المشاهدة المتاحة");
            }
            VideoView v = new VideoView();
            v.setUserId(userId);
            v.setVideoItemId(itemId);
            views.save(v);
            count++;
        }

        VideoProvider provider = providers.get(video.getProvider());
        if (provider == null) {
            throw new BusinessRuleException("مزوّد الفيديو غير مدعوم");
        }
        VideoProvider.Playback pb = provider.resolvePlayback(video);
        return new PlayGrant(pb.provider(), pb.embedRef(), count, video.getMaxViews(), watermark(userId));
    }

    /** Finishing twice (two tabs, a request sent again) is the same as once. */
    @Transactional
    public void complete(UUID userId, UUID lectureId, UUID itemId) {
        LectureItem item = requireVideoItem(lectureId, itemId);
        // Same access rule as the play-grant, and the video must actually have been played.
        requireEnrolled(userId, lectureId);
        Instant opened = views.findTopByUserIdAndVideoItemIdOrderByViewedAtAsc(userId, itemId)
                .map(VideoView::getViewedAt)
                .orElseThrow(() -> new BusinessRuleException(HttpStatus.FORBIDDEN, "يجب تشغيل الفيديو قبل تسجيل إكماله"));
        sequence.requireOpen(userId, item);
        if (completions.existsByUserIdAndVideoItemId(userId, itemId)) return;
        Integer length = videos.findById(itemId).map(Video::getDurationSeconds).orElse(null);
        if (length != null && Duration.between(opened, Instant.now()).toMillis() < length * 1000L * LEAST_WATCHED) {
            throw new BusinessRuleException("لم يتم تسجيل إكمال الفيديو لأنك تخطيت معظمه");
        }
        jdbc.update("insert into video_completion (user_id, video_item_id) values (:u, :i) on conflict do nothing",
                new MapSqlParameterSource("u", userId).addValue("i", itemId));
    }

    private void requireEnrolled(UUID userId, UUID lectureId) {
        if (!enrollments.existsByUserIdAndLectureIdAndStatus(userId, lectureId, "active")) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "أنت غير مشترك في هذه المحاضرة");
        }
    }

    /** Transaction-scoped advisory lock on (user, video item). */
    private void lockUserItem(UUID userId, UUID itemId) {
        jdbc.query("select pg_advisory_xact_lock(hashtext(:k))",
                new MapSqlParameterSource("k", userId + ":" + itemId),
                (ResultSetExtractor<Void>) rs -> null);
    }

    private String watermark(UUID userId) {
        return users.findById(userId)
                .map(u -> {
                    String name = (u.getFirstName() + " " + u.getSecondName()).strip();
                    String id = u.getPhone() != null && !u.getPhone().isBlank() ? u.getPhone()
                            : u.getUserNo() != null ? "#" + u.getUserNo() : u.getEmail();
                    return name + " · " + id;
                })
                .orElse("");
    }

    private LectureItem requireVideoItem(UUID lectureId, UUID itemId) {
        LectureItem item = items.findById(itemId)
                .orElseThrow(() -> new ResourceNotFoundException("العنصر غير موجود"));
        if (!item.getLectureId().equals(lectureId) || !"video".equals(item.getType())) {
            throw new BusinessRuleException("عنصر غير صالح");
        }
        if (!item.isPublished()) {
            throw new ResourceNotFoundException("العنصر غير موجود"); // a draft does not exist for students
        }
        return item;
    }
}
