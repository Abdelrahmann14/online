package com.online.catalog.item;

import com.online.catalog.item.ItemDtos.CreateItem;
import com.online.catalog.item.ItemDtos.ExamInput;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.exam.repository.QuestionRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Reorder lists must match the current set exactly; exam settings are bounded. */
class ReorderAndLimitsTest {

    private final UUID a = UUID.randomUUID(), b = UUID.randomUUID(), c = UUID.randomUUID();

    @Test
    void reorderNeedsExactlyTheCurrentIds() {
        Set<UUID> current = Set.of(a, b, c);
        assertThatCode(() -> ItemService.requireSameSet(current, List.of(c, a, b))).doesNotThrowAnyException();
        for (List<UUID> bad : Arrays.asList(null, List.of(a, b), List.of(a, b, c, UUID.randomUUID()),
                List.of(a, a, b), List.of(a, b, UUID.randomUUID()))) {
            assertThatThrownBy(() -> ItemService.requireSameSet(current, bad))
                    .isInstanceOf(BusinessRuleException.class)
                    .hasMessageContaining("حدّث الصفحة")
                    .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.CONFLICT));
        }
    }

    @Test
    void examSettingsAreBounded() {
        LectureItemRepository items = mock(LectureItemRepository.class);
        ExamRepository exams = mock(ExamRepository.class);
        LectureRepository lectures = mock(LectureRepository.class);
        when(lectures.existsById(any())).thenReturn(true);
        when(items.save(any(LectureItem.class))).thenAnswer(inv -> inv.getArgument(0));
        ItemService service = new ItemService(items, mock(VideoRepository.class), exams, lectures,
                mock(QuestionRepository.class), mock(NamedParameterJdbcTemplate.class));

        assertField(() -> service.create(UUID.randomUUID(), new CreateItem("exam", null,
                new ExamInput("امتحان", 10, 101, null, null, null, null), null)), "exam.pass_percentage");
        assertField(() -> service.create(UUID.randomUUID(), new CreateItem("exam", null,
                new ExamInput("امتحان", -5, 50, null, null, null, null), null)), "exam.duration_minutes");
        assertField(() -> service.create(UUID.randomUUID(), new CreateItem("exam", null,
                new ExamInput("امتحان", 1441, 50, null, null, null, null), null)), "exam.duration_minutes");
        assertField(() -> service.create(UUID.randomUUID(), new CreateItem("exam", null,
                new ExamInput("امتحان", 10, 50, null, "at_time", Instant.now().minusSeconds(3600), null), null)), "exam.result_at");

        // Update: the name is required there too.
        UUID id = UUID.randomUUID();
        LectureItem item = new LectureItem();
        item.setId(id);
        item.setType("exam");
        Exam e = new Exam();
        e.setLectureItemId(id);
        e.setName("قديم");
        when(items.findById(id)).thenReturn(Optional.of(item));
        when(exams.findById(id)).thenReturn(Optional.of(e));
        assertField(() -> service.update(id, new ItemDtos.UpdateItem(null, new ExamInput(" ", 10, 50, null, null, null, null))),
                "exam.name");
        assertField(() -> service.update(id, new ItemDtos.UpdateItem(null,
                new ExamInput("x".repeat(191), 10, 50, null, null, null, null))), "exam.name");
    }

    private static void assertField(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String field) {
        assertThatThrownBy(call).isInstanceOf(FieldValidationException.class)
                .satisfies(ex -> {
                    FieldValidationException fe = (FieldValidationException) ex;
                    assertThat(fe.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
                    assertThat(fe.getErrors()).containsKey(field);
                });
    }
}
