package com.online.push;

import com.online.catalog.browse.CatalogDtos.NewLectures;
import com.online.catalog.browse.CatalogDtos.Notice;
import com.online.catalog.browse.NewLectureService;
import com.online.push.PushService.Message;
import com.online.video.feedback.FeedbackDtos.MyReplies;
import com.online.video.feedback.FeedbackService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PushDispatcherTest {

    private final PushService push = mock(PushService.class);
    private final PushSubscriptionRepository subscriptions = mock(PushSubscriptionRepository.class);
    private final NewLectureService notices = mock(NewLectureService.class);
    private final FeedbackService feedback = mock(FeedbackService.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final PushDispatcher dispatcher = new PushDispatcher(push, subscriptions, notices, feedback, jdbc);

    private final UUID student = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        JdbcTemplate plain = mock(JdbcTemplate.class);
        when(jdbc.getJdbcTemplate()).thenReturn(plain);
        when(plain.queryForObject(anyString(), eq(Timestamp.class))).thenReturn(Timestamp.from(Instant.now()));
        when(push.enabled()).thenReturn(true);
        when(subscriptions.subscribedStudents()).thenReturn(List.of(student));
        when(subscriptions.advanceNotices(any(), any())).thenReturn(1);
    }

    @AfterEach
    void tearDown() {
        dispatcher.stop();
    }

    private static PushSubscription device() {
        PushSubscription d = new PushSubscription();
        d.setNoticesUntil(Instant.now().minusSeconds(3600));
        return d;
    }

    private static Notice notice(boolean read) {
        return new Notice("lecture", UUID.randomUUID(), "الدرس", null, UUID.randomUUID(), "المحاضرة",
                UUID.randomUUID(), "كورس", "online", BigDecimal.TEN, Instant.now(), false, read);
    }

    @Test
    void theBellAndTheBadgeAreWorkedOutOncePerStudentNotPerDevice() {
        PushSubscription phone = device();
        PushSubscription laptop = device();
        when(push.devices(student)).thenReturn(List.of(phone, laptop));
        when(notices.recent(student)).thenReturn(new NewLectures(2, List.of(notice(false))));
        when(feedback.myReplies(student)).thenReturn(new MyReplies(1, List.of()));

        dispatcher.notices();

        verify(push, timeout(2000)).send(eq(phone), argThat((Message m) -> m.unread() == 3));
        verify(push, timeout(2000)).send(eq(laptop), argThat((Message m) -> m.unread() == 3));
        verify(notices, times(1)).recent(student);
        verify(feedback, times(1)).myReplies(student);
    }

    @Test
    void noBadgeQueryWhenNothingIsToBeSent() {
        when(push.devices(student)).thenReturn(List.of(device()));
        when(notices.recent(student)).thenReturn(new NewLectures(0, List.of(notice(true))));

        dispatcher.notices();

        verify(feedback, never()).myReplies(any());
        verify(push, never()).send(any(PushSubscription.class), any());
    }
}
