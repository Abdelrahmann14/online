package com.online.video.feedback;

import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.exception.TooManyAttemptsException;
import com.online.enrollment.EnrollmentRepository;
import com.online.user.repository.UserRepository;
import com.online.video.feedback.FeedbackDtos.CommentRequest;
import com.online.video.feedback.FeedbackDtos.NoteRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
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
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class FeedbackServiceTest {

    private final VideoNoteRepository notes = mock(VideoNoteRepository.class);
    private final VideoCommentRepository comments = mock(VideoCommentRepository.class);
    private final LectureItemRepository items = mock(LectureItemRepository.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
    private final FeedbackService service = new FeedbackService(notes, comments, items, enrollments,
            mock(UserRepository.class), jdbc, events);

    private final UUID student = UUID.randomUUID();
    private final UUID teacher = UUID.randomUUID();
    private final UUID lecture = UUID.randomUUID();
    private final LectureItem video = new LectureItem();

    @BeforeEach
    void aVideoOfAnOpenLecture() {
        video.setLectureId(lecture);
        video.setType("video");
        video.setPublishedAt(Instant.now());
        when(items.findById(video.getId())).thenReturn(Optional.of(video));
        when(enrollments.existsByUserIdAndLectureIdAndStatus(student, lecture, "active")).thenReturn(true);
        when(notes.save(any())).thenAnswer(i -> i.getArgument(0));
    }

    private VideoComment sent(UUID author, String body, long secondsAgo) {
        VideoComment c = new VideoComment();
        c.setStudentId(student);
        c.setVideoItemId(video.getId());
        c.setAuthorId(author);
        c.setFromStaff(author.equals(teacher));
        c.setBody(body);
        c.setCreatedAt(Instant.now().minusSeconds(secondsAgo));
        when(comments.findTopByStudentIdAndVideoItemIdAndAuthorIdOrderByCreatedAtDesc(student, video.getId(), author))
                .thenReturn(Optional.of(c));
        return c;
    }

    /** Its answer was lost on a weak line, or the button was pressed twice. */
    @Test
    void theSameQuestionSentAgainIsOneQuestion() {
        VideoComment first = sent(student, "ما الفرق؟", 20);

        assertThat(service.ask(student, lecture, video.getId(), new CommentRequest(" ما الفرق؟ ", 5)).id()).isEqualTo(first.getId());

        verify(comments, never()).save(any());
        verify(events, never()).publishEvent(any());
    }

    @Test
    void theSameWordsLaterAreANewQuestion() {
        VideoComment first = sent(student, "ما الفرق؟", 600);

        assertThat(service.ask(student, lecture, video.getId(), new CommentRequest("ما الفرق؟", 5)).id()).isNotEqualTo(first.getId());

        verify(comments).save(any());
        verify(events).publishEvent(any(FeedbackService.QuestionAsked.class));
    }

    @Test
    void manyQuestionsInARowHaveToWait() {
        when(comments.countByStudentIdAndFromStaffFalseAndCreatedAtAfter(eq(student), any())).thenReturn(10L);

        assertThatThrownBy(() -> service.ask(student, lecture, video.getId(), new CommentRequest("سؤال", null)))
                .isInstanceOf(TooManyAttemptsException.class);
        verify(comments, never()).save(any());
    }

    /** Wide spaces and direction marks pass a plain "not blank" check, and the database's too. */
    @Test
    void aMessageWithNothingToSeeIsRefused() {
        assertThatThrownBy(() -> service.ask(student, lecture, video.getId(), new CommentRequest("\u2003\u200f\u200b", null)))
                .isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.addNote(student, lecture, video.getId(), new NoteRequest("\u00a0\u200f", null)))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(service.addNote(student, lecture, video.getId(), new NoteRequest("أ\u0000ب", null)).body()).isEqualTo("أب");
    }

    @Test
    void notesAndQuestionsNeedTheLecture() {
        UUID other = UUID.randomUUID();
        assertThatThrownBy(() -> service.listNotes(other, lecture, video.getId())).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.myThread(other, lecture, video.getId())).isInstanceOf(BusinessRuleException.class);
        video.setPublishedAt(null);
        assertThatThrownBy(() -> service.myThread(student, lecture, video.getId())).isInstanceOf(ResourceNotFoundException.class);
    }

    /** A question that arrived while the answer was being written was seen by nobody yet. */
    @Test
    void answeringDoesNotMarkQuestionsRead() {
        when(comments.countByStudentIdAndVideoItemId(student, video.getId())).thenReturn(2L);

        service.reply(teacher, student, video.getId(), new CommentRequest("الإجابة", null));

        verify(comments).save(any());
        verify(comments, never()).markReadByStaff(any(), any(), any());
    }

    @Test
    void openingAThreadMarksItReadBeforeReadingIt() {
        VideoComment q = sent(student, "سؤال", 5);
        when(comments.findByStudentIdAndVideoItemIdOrderByCreatedAtAsc(student, video.getId())).thenReturn(List.of(q));

        service.staffThread(student, video.getId());

        InOrder order = inOrder(comments);
        order.verify(comments).markReadByStaff(eq(student), eq(video.getId()), any());
        order.verify(comments).findByStudentIdAndVideoItemIdOrderByCreatedAtAsc(student, video.getId());
    }

    @Test
    void searchTextIsMatchedAsItIsWritten() {
        when(jdbc.queryForObject(anyString(), any(SqlParameterSource.class), eq(Long.class))).thenReturn(0L);

        service.threads("waiting", " 50%_ ", PageRequest.of(0, 30));

        ArgumentCaptor<SqlParameterSource> p = ArgumentCaptor.forClass(SqlParameterSource.class);
        verify(jdbc, times(1)).queryForObject(anyString(), p.capture(), eq(Long.class));
        assertThat(p.getValue().getValue("like")).isEqualTo("%50\\%\\_%");
    }
}
