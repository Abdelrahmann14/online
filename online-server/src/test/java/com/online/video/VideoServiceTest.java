package com.online.video;

import com.online.catalog.item.ItemSequence;
import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.catalog.item.Video;
import com.online.catalog.item.VideoRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.enrollment.EnrollmentRepository;
import com.online.user.repository.UserRepository;
import com.online.video.provider.YoutubeVideoProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class VideoServiceTest {

    private final VideoViewRepository views = mock(VideoViewRepository.class);
    private final VideoCompletionRepository completions = mock(VideoCompletionRepository.class);
    private final VideoRepository videos = mock(VideoRepository.class);
    private final LectureItemRepository items = mock(LectureItemRepository.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final VideoService service = new VideoService(views, completions, videos, items, enrollments,
            List.of(new YoutubeVideoProvider()), mock(ItemSequence.class), mock(UserRepository.class), jdbc);

    private final UUID student = UUID.randomUUID();
    private final UUID lecture = UUID.randomUUID();
    private final LectureItem item = new LectureItem();
    private final Video video = new Video();

    @BeforeEach
    void aVideoOfAnOpenLecture() {
        item.setLectureId(lecture);
        item.setType("video");
        item.setPublishedAt(Instant.now());
        video.setLectureItemId(item.getId());
        video.setExternalRef("abcdefghijk");
        video.setDurationSeconds(3600);
        when(items.findById(item.getId())).thenReturn(Optional.of(item));
        when(videos.findById(item.getId())).thenReturn(Optional.of(video));
        when(enrollments.existsByUserIdAndLectureIdAndStatus(student, lecture, "active")).thenReturn(true);
    }

    private void firstOpened(long minutesAgo) {
        VideoView v = new VideoView();
        v.setViewedAt(Instant.now().minusSeconds(minutesAgo * 60));
        when(views.findTopByUserIdAndVideoItemIdOrderByViewedAtAsc(student, item.getId())).thenReturn(Optional.of(v));
    }

    private void verifyRecorded(boolean recorded) {
        verify(jdbc, recorded ? org.mockito.Mockito.times(1) : never())
                .update(contains("into video_completion"), any(SqlParameterSource.class));
    }

    @Test
    void jumpingToTheEndIsNotWatching() {
        firstOpened(1);
        assertThatThrownBy(() -> service.complete(student, lecture, item.getId())).isInstanceOf(BusinessRuleException.class);
        verifyRecorded(false);
    }

    @Test
    void anHourWatchedAtDoubleSpeedCounts() {
        firstOpened(31);
        service.complete(student, lecture, item.getId());
        verifyRecorded(true);
    }

    @Test
    void aVideoOfUnknownLengthIsTakenAtItsWord() {
        video.setDurationSeconds(null);
        firstOpened(0);
        service.complete(student, lecture, item.getId());
        verifyRecorded(true);
    }

    @Test
    void neverPlayedIsNeverComplete() {
        assertThatThrownBy(() -> service.complete(student, lecture, item.getId())).isInstanceOf(BusinessRuleException.class);
        verifyRecorded(false);
    }

    @Test
    void finishingAgainChangesNothing() {
        firstOpened(0);
        when(completions.existsByUserIdAndVideoItemId(student, item.getId())).thenReturn(true);
        service.complete(student, lecture, item.getId());
        verifyRecorded(false);
    }

    /** The lecture was taken back while the video was open on the page. */
    @Test
    void aClosedLectureNeitherPlaysNorCompletes() {
        firstOpened(31);
        when(enrollments.existsByUserIdAndLectureIdAndStatus(student, lecture, "active")).thenReturn(false);
        assertThatThrownBy(() -> service.complete(student, lecture, item.getId())).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.playGrant(student, lecture, item.getId())).isInstanceOf(BusinessRuleException.class);
        verifyRecorded(false);
        verify(views, never()).save(any());
    }

    @Test
    void theLastViewCanBeReopenedAtOnceButNotLater() {
        video.setMaxViews(2);
        when(views.countByUserIdAndVideoItemId(student, item.getId())).thenReturn(2L);
        VideoView last = new VideoView();
        when(views.findTopByUserIdAndVideoItemIdOrderByViewedAtDesc(student, item.getId())).thenReturn(Optional.of(last));

        assertThat(service.playGrant(student, lecture, item.getId()).views_used()).isEqualTo(2);

        last.setViewedAt(Instant.now().minusSeconds(120));
        assertThatThrownBy(() -> service.playGrant(student, lecture, item.getId())).isInstanceOf(BusinessRuleException.class);
        verify(views, never()).save(any());
        verify(jdbc, never()).update(anyString(), any(SqlParameterSource.class));
    }
}
