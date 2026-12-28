package com.online.catalog.course;

import com.online.catalog.course.CourseDtos.CourseRequest;
import com.online.catalog.grade.GradeRepository;
import com.online.catalog.lecture.LectureDeletion;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.storage.ImageSanitizer;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** A course goes to another grade only while nothing sold depends on the one it has. */
class CourseMoveTest {

    private final CourseRepository courses = mock(CourseRepository.class);
    private final EntityManager em = mock(EntityManager.class);
    private final Query tied = mock(Query.class);
    private final CourseService service = new CourseService(courses, mock(GradeRepository.class),
            mock(CourseImageRepository.class), mock(ImageSanitizer.class), mock(LectureRepository.class), mock(LectureDeletion.class));
    private final Course course = new Course();
    private final UUID other = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(service, "em", em);
        course.setGradeId(UUID.randomUUID());
        when(courses.findById(course.getId())).thenReturn(Optional.of(course));
        when(em.createNativeQuery(anyString())).thenReturn(tied);
        when(tied.setParameter(anyString(), any())).thenReturn(tied);
    }

    private void saveWithGrade(UUID grade) {
        service.update(course.getId(), new CourseRequest(" كورس ", grade, "وصف", null, null));
    }

    @Test
    void notWhileAnOfferHoldsItsLecturesOrStudentsHoldTheirCodes() {
        UUID before = course.getGradeId();
        when(tied.getSingleResult()).thenReturn(new Object[]{"«باقة»", 0L});
        assertThatThrownBy(() -> saveWithGrade(other)).isInstanceOf(BusinessRuleException.class).hasMessageContaining("«باقة»");
        when(tied.getSingleResult()).thenReturn(new Object[]{null, 3L});
        assertThatThrownBy(() -> saveWithGrade(other)).isInstanceOf(BusinessRuleException.class).hasMessageContaining("(3)");
        assertThat(course.getGradeId()).isEqualTo(before);

        when(tied.getSingleResult()).thenReturn(new Object[]{null, 0L});
        saveWithGrade(other);
        assertThat(course.getGradeId()).isEqualTo(other);
    }

    @Test
    void anythingElseOfItCanAlwaysBeChanged() {
        saveWithGrade(course.getGradeId());
        assertThat(course.getName()).isEqualTo("كورس");
        verify(em, never()).createNativeQuery(anyString());
    }
}
