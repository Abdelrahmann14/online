package com.online.catalog.item;

import com.online.catalog.item.ItemDtos.CreateItem;
import com.online.catalog.item.ItemDtos.ExamInput;
import com.online.catalog.item.ItemDtos.ItemDto;
import com.online.catalog.item.ItemDtos.VideoInput;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.exam.entity.Question;
import com.online.exam.repository.QuestionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.lang.reflect.Field;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** A: draft / published lecture items. */
class ItemPublishTest {

    private final LectureItemRepository items = mock(LectureItemRepository.class);
    private final VideoRepository videos = mock(VideoRepository.class);
    private final ExamRepository exams = mock(ExamRepository.class);
    private final LectureRepository lectures = mock(LectureRepository.class);
    private final QuestionRepository questions = mock(QuestionRepository.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final Map<UUID, LectureItem> store = new HashMap<>();
    private ItemService service;

    @BeforeEach
    void setUp() {
        service = new ItemService(items, videos, exams, lectures, questions, jdbc);
        when(lectures.existsById(any())).thenReturn(true);
        when(items.save(any(LectureItem.class))).thenAnswer(inv -> {
            LectureItem i = inv.getArgument(0);
            store.put(i.getId(), i);
            return i;
        });
        when(items.findById(any())).thenAnswer(inv -> Optional.ofNullable(store.get(inv.<UUID>getArgument(0))));
        when(exams.save(any(Exam.class))).thenAnswer(inv -> {
            Exam e = inv.getArgument(0);
            when(exams.findById(e.getLectureItemId())).thenReturn(Optional.of(e));
            return e;
        });
        when(videos.save(any(Video.class))).thenAnswer(inv -> {
            Video v = inv.getArgument(0);
            when(videos.findById(v.getLectureItemId())).thenReturn(Optional.of(v));
            return v;
        });
    }

    /** The exam holds this many questions with text. */
    private void has(ItemDto exam, int n) {
        when(questions.findByExamItemIdOrderBySortOrderAsc(exam.id())).thenReturn(
                java.util.stream.IntStream.range(0, n).mapToObj(i -> question("سؤال")).toList());
    }

    private static Question question(String text) {
        Question q = new Question();
        q.setText(text);
        return q;
    }

    private ItemDto newExam() {
        return service.create(UUID.randomUUID(), new CreateItem("exam", null,
                new ExamInput("امتحان", 10, 50, null, null, null, null), true));
    }

    @Test
    void aNewExamIsADraftAndCannotBePublishedWithoutQuestions() {
        ItemDto exam = newExam();
        assertThat(exam.published()).isFalse(); // even when "published" was asked for

        has(exam, 0);
        assertThatThrownBy(() -> service.setPublished(exam.id(), true))
                .isInstanceOf(BusinessRuleException.class)
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY))
                .hasMessageContaining("بدون أسئلة");
        assertThat(store.get(exam.id()).isPublished()).isFalse();

        has(exam, 1);
        ItemDto published = service.setPublished(exam.id(), true);
        assertThat(published.published()).isTrue();
        assertThat(published.published_at()).isNotNull();

        assertThat(service.setPublished(exam.id(), false).published()).isFalse();
    }

    @Test
    void aQuestionWithoutTextOrPictureDoesNotMakeAnExamPublishable() {
        ItemDto exam = newExam();
        Question waiting = question(" ");
        when(questions.findByExamItemIdOrderBySortOrderAsc(exam.id())).thenReturn(List.of(waiting));
        assertThatThrownBy(() -> service.setPublished(exam.id(), true)).hasMessageContaining("بدون أسئلة");

        waiting.setImageUpdatedAt(Instant.now());
        assertThat(service.setPublished(exam.id(), true).question_count()).isEqualTo(1);
    }

    @Test
    void rightAnswersAfterTheLastAttemptNeedALimit() {
        ItemDto exam = newExam();
        assertThat(exam.exam().answers_mode()).isEqualTo("each_attempt");
        assertThatThrownBy(() -> service.update(exam.id(), exam("last_attempt", null)))
                .isInstanceOfSatisfying(FieldValidationException.class,
                        e -> assertThat(e.getErrors()).containsKey("exam.answers_mode"));
        assertThatThrownBy(() -> service.update(exam.id(), exam("never", 2)))
                .isInstanceOf(FieldValidationException.class);

        assertThat(service.update(exam.id(), exam("last_attempt", 2)).exam().answers_mode()).isEqualTo("last_attempt");
        // A page opened before the setting existed sends nothing: it stays as it is.
        assertThat(service.update(exam.id(), exam(null, 3)).exam().answers_mode()).isEqualTo("last_attempt");
        assertThat(service.update(exam.id(), exam("each_attempt", null)).exam().answers_mode()).isEqualTo("each_attempt");
    }

    private static ItemDtos.UpdateItem exam(String answersMode, Integer maxAttempts) {
        return new ItemDtos.UpdateItem(null, new ExamInput("امتحان", 10, 50, maxAttempts, null, null, answersMode));
    }

    @Test
    void republishingStampsANewAnnouncementTime() throws Exception {
        ItemDto exam = newExam();
        has(exam, 2);
        service.setPublished(exam.id(), true);
        Instant first = store.get(exam.id()).getPublishedAt();
        service.setPublished(exam.id(), false);
        Thread.sleep(5);
        service.setPublished(exam.id(), true);
        assertThat(store.get(exam.id()).getPublishedAt()).isAfter(first);
    }

    @Test
    void aVideoIsPublishedOnCreateUnlessADraftIsAsked() {
        ItemDto v = service.create(UUID.randomUUID(), new CreateItem("video",
                new VideoInput("فيديو", null, "abcdefghijk", 60, null), null, null));
        assertThat(v.published()).isTrue();
        ItemDto draft = service.create(UUID.randomUUID(), new CreateItem("video",
                new VideoInput("فيديو", null, "abcdefghijk", 60, null), null, false));
        assertThat(draft.published()).isFalse();
    }

    @Test
    void deletingAnItemStudentsUsedIsRefused() {
        ItemDto exam = newExam();
        when(jdbc.queryForObject(anyString(), any(SqlParameterSource.class), eq(Boolean.class))).thenReturn(true);
        assertThatThrownBy(() -> service.delete(exam.id()))
                .isInstanceOf(BusinessRuleException.class)
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.CONFLICT))
                .hasMessageContaining("ألغِ نشره");
        verify(items, never()).delete(any());

        when(jdbc.queryForObject(anyString(), any(SqlParameterSource.class), eq(Boolean.class))).thenReturn(false);
        service.delete(exam.id());
        verify(items).delete(store.get(exam.id()));
    }

    @Test
    void draftsNeitherHoldNorWaitInTheSequence() {
        LectureItem draftExam = item("exam", false);
        LectureItem video = item("video", true);
        LectureItem exam = item("exam", true);
        LectureItem after = item("video", true);
        Set<UUID> blocked = ItemSequence.blockedIds(List.of(draftExam, video, exam, after), Set.of());
        assertThat(blocked).containsExactly(after.getId());
        assertThat(ItemSequence.blockedIds(List.of(draftExam, video), Set.of())).isEmpty();
    }

    /** No bell entry or push for drafts, or for an exam without questions. */
    @Test
    void onlyPublishedItemsAndExamsWithQuestionsAreAnnounced() throws Exception {
        Field f = com.online.catalog.browse.NewLectureService.class.getDeclaredField("ANNOUNCED");
        f.setAccessible(true);
        String announced = (String) f.get(null);
        assertThat(announced).contains("i.published_at is not null")
                .contains("i.type <> 'exam' or exists (select 1 from question q where q.exam_item_id = i.id)");
        // The item feed is timed by publication, and the push trigger watches the same column.
        String src = java.nio.file.Files.readString(java.nio.file.Path.of(
                "src/main/java/com/online/catalog/browse/NewLectureService.java"));
        assertThat(src).contains("i.published_at > greatest(").doesNotContain("i.created_at > greatest(");
        String push = java.nio.file.Files.readString(java.nio.file.Path.of(
                "src/main/java/com/online/push/PushDispatcher.java"));
        assertThat(push).contains("select max(published_at) from lecture_item")
                .doesNotContain("select max(created_at) from lecture_item");
    }

    private static LectureItem item(String type, boolean published) {
        LectureItem i = new LectureItem();
        i.setType(type);
        i.setPublishedAt(published ? Instant.now() : null);
        return i;
    }
}
