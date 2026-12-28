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
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import java.util.stream.Stream;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.doAnswer;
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

    /** One queue of 500 for everything dropped the first devices of a large grade, already marked as told. */
    @Test
    void everyDeviceOfALargeGradeIsToldAndTheNextCheckWaitsForThem() {
        List<UUID> grade = Stream.generate(UUID::randomUUID).limit(700).toList();
        when(subscriptions.subscribedStudents()).thenReturn(grade);
        when(push.devices(any())).thenAnswer(i -> List.of(device()));
        when(notices.recent(any())).thenReturn(new NewLectures(1, List.of(notice(false))));
        when(feedback.myReplies(any())).thenReturn(new MyReplies(0, List.of()));
        CountDownLatch slow = new CountDownLatch(1);
        doAnswer(i -> slow.await(5, TimeUnit.SECONDS)).when(push).send(any(PushSubscription.class), any());

        dispatcher.notices();
        dispatcher.notices(); // the first ones are still on their way
        slow.countDown();

        verify(push, timeout(5000).times(700)).send(any(PushSubscription.class), any());
        verify(subscriptions, times(1)).subscribedStudents();
    }

    @Test
    void oneStudentsTroubleDoesNotKeepTheOthersFromHearing() {
        UUID broken = UUID.randomUUID();
        when(subscriptions.subscribedStudents()).thenReturn(List.of(broken, student));
        when(push.devices(student)).thenReturn(List.of(device()));
        when(notices.recent(broken)).thenThrow(new IllegalStateException("x"));
        when(notices.recent(student)).thenReturn(new NewLectures(1, List.of(notice(false))));
        when(feedback.myReplies(student)).thenReturn(new MyReplies(0, List.of()));

        dispatcher.notices();
        verify(push, timeout(2000)).send(any(PushSubscription.class), any());

        // Looked at again on the next check, though nothing new was published.
        verify(subscriptions, timeout(2000)).advanceNotices(any(), any());
        await(() -> {
            dispatcher.notices();
            verify(notices, atLeast(2)).recent(broken);
        });
    }

    @Test
    void aQuestionOpensItsOwnConversation() {
        UUID item = UUID.randomUUID();
        UUID teacher = UUID.randomUUID();
        when(jdbc.queryForList(anyString(), any(SqlParameterSource.class))).thenReturn(List.of(Map.of("student_id", student,
                "body", "ما الفرق؟", "video_item_id", item, "video_title", "النحو", "first_name", "منى", "second_name", "علي")));
        when(subscriptions.subscribedStaff(student)).thenReturn(List.of(teacher));

        dispatcher.onQuestion(new FeedbackService.QuestionAsked(UUID.randomUUID()));

        verify(push, timeout(2000)).send(eq(teacher), argThat((Message m) ->
                m.link().equals("/admin/comments?t=" + student + ":" + item) && m.title().equals("سؤال جديد من منى علي")));
    }

    /** The job that sent the last one may still be finishing: a check in that moment waits for the next. */
    private static void await(Runnable check) {
        for (int i = 0; ; i++) {
            try {
                check.run();
                return;
            } catch (AssertionError e) {
                if (i == 50) throw e;
                LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
            }
        }
    }
}
