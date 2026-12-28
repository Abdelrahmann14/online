package com.online.catalog.lecture;

import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.lecture.LectureDeletion.Ties;
import com.online.catalog.lecture.LectureDtos.LectureRequest;
import com.online.catalog.material.MaterialService;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Prices of center lectures, and what keeps a lecture or a course from being deleted. */
class LectureRulesTest {

    private final LectureRepository lectures = mock(LectureRepository.class);
    private final CourseRepository courses = mock(CourseRepository.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final MaterialService materials = mock(MaterialService.class);
    private final LectureDeletion deletion = new LectureDeletion(jdbc, materials);
    private final LectureService service = new LectureService(lectures, courses, deletion);

    private Course course(String type) {
        Course c = new Course();
        c.setType(type);
        when(courses.findById(c.getId())).thenReturn(Optional.of(c));
        return c;
    }

    private static LectureRequest request(String price) {
        return new LectureRequest(" محاضرة ", null, new BigDecimal(price), null);
    }

    @Test
    void aCenterLectureTakesNoPrice() {
        assertThat(service.create(course("center").getId(), request("60")).price()).isEqualByComparingTo("0");
        assertThat(service.create(course("online").getId(), request("60")).price()).isEqualByComparingTo("60");
    }

    /** What it cost before its course became a center one is kept, for the day it is sold online again. */
    @Test
    void editingACenterLectureLeavesItsStoredPrice() {
        for (String type : List.of("center", "online")) {
            Lecture l = new Lecture();
            l.setCourseId(course(type).getId());
            l.setPrice(new BigDecimal("50"));
            when(lectures.findById(l.getId())).thenReturn(Optional.of(l));
            service.update(l.getId(), request("0"));
            assertThat(l.getPrice()).as(type).isEqualByComparingTo("center".equals(type) ? "50" : "0");
            assertThat(l.getName()).isEqualTo("محاضرة");
        }
    }

    @Test
    void pricesFitTheirColumn() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            Validator v = factory.getValidator();
            assertThat(v.validate(request("99999999.99"))).isEmpty();
            for (String bad : List.of("100000000", "1.239", "-1")) assertThat(v.validate(request(bad))).as(bad).isNotEmpty();
        }
    }

    @Test
    void theLecturesOfACourseThatIsNotThereAreNotAnEmptyList() {
        assertThatThrownBy(() -> service.listByCourse(UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void whatStudentsHaveOrPaidForKeepsItFromBeingDeleted() {
        assertThatCode(() -> LectureDeletion.refuse(new Ties(false, false, null, false), false)).doesNotThrowAnyException();
        refused(new Ties(true, true, "«س»", true), "مرتبطة بأكواد", "أوقفها");
        refused(new Ties(false, true, "«س»", true), "طلاب مشتركون", "أوقفها");
        refused(new Ties(false, false, "«باقة الترم»", true), "«باقة الترم»", "أخرجها من العروض أولًا");
        refused(new Ties(false, false, null, true), "سبق أن دخلها طلاب", "أوقفها");
        assertThatThrownBy(() -> LectureDeletion.refuse(new Ties(false, true, null, false), true))
                .hasMessageContaining("كورس فيه طلاب مشتركون").hasMessageContaining("أوقفه بدلًا من حذفه");
    }

    private static void refused(Ties ties, String... said) {
        assertThatThrownBy(() -> LectureDeletion.refuse(ties, false)).isInstanceOf(BusinessRuleException.class)
                .hasMessageContainingAll(said);
    }

    /** Locked before anything is counted, or a purchase could slip in between and be deleted with the lecture. */
    @Test
    void theLectureIsLockedThenCheckedThenDeleted() {
        Lecture l = new Lecture();
        when(lectures.findById(l.getId())).thenReturn(Optional.of(l));
        ties(new Ties(false, false, null, false));
        service.delete(l.getId());
        InOrder order = inOrder(jdbc, materials, lectures);
        order.verify(jdbc).queryForList(contains("for update"), any(SqlParameterSource.class));
        order.verify(jdbc).queryForObject(contains("enrollment"), any(SqlParameterSource.class), any(RowMapper.class));
        order.verify(materials).deleteFilesOf(List.of(l.getId()));
        order.verify(lectures).delete(l);
    }

    @Test
    void aRefusedDeleteTouchesNothing() {
        Lecture l = new Lecture();
        ties(new Ties(false, true, null, false));
        assertThatThrownBy(() -> service.delete(l.getId())).isInstanceOf(BusinessRuleException.class);
        verify(materials, never()).deleteFilesOf(anyList());
        verify(lectures, never()).delete(any());
    }

    @SuppressWarnings("unchecked")
    private void ties(Ties t) {
        when(jdbc.queryForObject(any(String.class), any(SqlParameterSource.class), any(RowMapper.class))).thenReturn(t);
    }
}
