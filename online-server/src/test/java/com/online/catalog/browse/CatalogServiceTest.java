package com.online.catalog.browse;

import com.online.catalog.browse.CatalogDtos.CatalogCourse;
import com.online.catalog.browse.CatalogDtos.CatalogCourseDetail;
import com.online.catalog.browse.CatalogDtos.CatalogItem;
import com.online.catalog.browse.CatalogDtos.LectureDoor;
import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.catalog.item.Exam;
import com.online.catalog.item.ExamRepository;
import com.online.catalog.item.LectureItem;
import com.online.catalog.item.LectureItemRepository;
import com.online.catalog.item.VideoRepository;
import com.online.catalog.lecture.Lecture;
import com.online.catalog.lecture.LectureRepository;
import com.online.catalog.material.MaterialRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.enrollment.Enrollment;
import com.online.enrollment.EnrollmentRepository;
import com.online.user.entity.AppUser;
import com.online.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CatalogServiceTest {

    private final GradeRepository grades = mock(GradeRepository.class);
    private final CourseRepository courses = mock(CourseRepository.class);
    private final LectureRepository lectures = mock(LectureRepository.class);
    private final LectureItemRepository items = mock(LectureItemRepository.class);
    private final ExamRepository exams = mock(ExamRepository.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final StudentProgressRepository progress = mock(StudentProgressRepository.class);
    private final CatalogService service = new CatalogService(grades, courses, lectures, items,
            mock(VideoRepository.class), exams, mock(MaterialRepository.class), enrollments, users, progress);

    private final Grade grade = new Grade();
    private final AppUser student = new AppUser();

    @BeforeEach
    void aStudentOfTheGrade() {
        grade.setLabelAr("الصف الأول");
        student.setGradeId(grade.getId());
        when(grades.findById(grade.getId())).thenReturn(Optional.of(grade));
        when(users.findById(student.getId())).thenReturn(Optional.of(student));
    }

    private Course course(String type) {
        Course c = new Course();
        c.setName("كورس");
        c.setType(type);
        c.setGradeId(grade.getId());
        when(courses.findById(c.getId())).thenReturn(Optional.of(c));
        when(courses.findByGradeIdAndStatusOrderByCreatedAtDesc(grade.getId(), "active")).thenReturn(List.of(c));
        return c;
    }

    private Lecture lecture(Course c, String price) {
        Lecture l = new Lecture();
        l.setName("محاضرة");
        l.setCourseId(c.getId());
        l.setPrice(new BigDecimal(price));
        when(lectures.findById(l.getId())).thenReturn(Optional.of(l));
        when(lectures.findByCourseIdAndStatusOrderByCreatedAtAsc(c.getId(), "active")).thenReturn(List.of(l));
        when(lectures.activeCourseStats(any())).thenReturn(List.<Object[]>of(new Object[]{c.getId(), 1L, l.getPrice()}));
        return l;
    }

    private Enrollment had(Lecture l, String status, String revokedBy) {
        Enrollment e = new Enrollment();
        e.setStatus(status);
        e.setRevokedBy(revokedBy);
        when(enrollments.findByUserIdAndLectureId(student.getId(), l.getId())).thenReturn(Optional.of(e));
        return e;
    }

    /** Center courses are free by the owner's rule, though their lectures carry a price. */
    @Test
    void aCenterCourseShowsNoPriceAnywhere() {
        Course c = course("center");
        Lecture l = lecture(c, "75");

        CatalogCourse card = service.myCourses(student.getId()).get(0);
        CatalogCourseDetail page = service.courseDetail(student.getId(), false, c.getId());

        assertThat(card.total_price()).isZero();
        assertThat(page.total_price()).isZero();
        assertThat(page.lectures().get(0).price()).isZero();
        assertThat(service.lectureDoor(student.getId(), false, l.getId()).free()).isTrue();
    }

    @Test
    void anOnlineCourseKeepsItsPrices() {
        Course c = course("online");
        Lecture l = lecture(c, "75");

        assertThat(service.myCourses(student.getId()).get(0).total_price()).isEqualByComparingTo("75");
        assertThat(service.courseDetail(student.getId(), false, c.getId()).total_price()).isEqualByComparingTo("75");
        assertThat(service.lectureDoor(student.getId(), false, l.getId()).free()).isFalse();
    }

    /** What is counted on the course page is what opens inside: a draft is nobody's business. */
    @Test
    void onlyPublishedItemsAreCounted() {
        Course c = course("online");
        Lecture l = lecture(c, "75");
        when(lectures.itemCounts(any())).thenReturn(List.<Object[]>of(new Object[]{l.getId(), 9L}));
        when(items.typeCounts(any())).thenReturn(List.of(new Object[]{l.getId(), "video", 2L}, new Object[]{l.getId(), "exam", 1L}));

        assertThat(service.courseDetail(student.getId(), false, c.getId()).lectures().get(0).item_count()).isEqualTo(3);
    }

    @Test
    void contentIsForThoseTheLectureIsOpenTo() {
        Lecture l = lecture(course("center"), "0");

        assertThatThrownBy(() -> service.lectureContent(student.getId(), l.getId())).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void theDoorSaysWhyALectureIsClosed() {
        Lecture l = lecture(course("online"), "75");
        assertThat(service.lectureDoor(student.getId(), false, l.getId()))
                .extracting(LectureDoor::closed_by, LectureDoor::available).containsExactly(null, true);

        had(l, "revoked", Enrollment.OFFER_ACTOR);
        assertThat(service.lectureDoor(student.getId(), false, l.getId()).closed_by()).isEqualTo("offer");

        had(l, "revoked", UUID.randomUUID().toString());
        assertThat(service.lectureDoor(student.getId(), false, l.getId()).closed_by()).isEqualTo("staff");
    }

    @Test
    void aHiddenLectureAndAnotherGradesHaveNoDoorUnlessTheStudentHadThem() {
        Lecture hidden = lecture(course("online"), "75");
        hidden.setStatus("inactive");
        assertThatThrownBy(() -> service.lectureDoor(student.getId(), false, hidden.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
        had(hidden, "revoked", null);
        assertThat(service.lectureDoor(student.getId(), false, hidden.getId()).available()).isFalse();

        Lecture elsewhere = lecture(course("online"), "75");
        student.setGradeId(UUID.randomUUID());
        assertThatThrownBy(() -> service.lectureDoor(student.getId(), false, elsewhere.getId()))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(service.lectureDoor(student.getId(), true, elsewhere.getId()).available()).isFalse();
    }

    /** Whether an exam was passed is part of its result: said only once the result shows. */
    @Test
    void aPassedExamIsSaidOnlyWhenItsResultShows() {
        Lecture l = lecture(course("online"), "75");
        when(enrollments.existsByUserIdAndLectureIdAndStatus(student.getId(), l.getId(), "active")).thenReturn(true);
        LectureItem first = exam(l, 1), second = exam(l, 2);
        Exam open = details(first), hidden = details(second);
        hidden.setResultMode("hidden");
        when(items.findByLectureIdAndPublishedAtIsNotNullOrderBySortOrderAsc(l.getId())).thenReturn(List.of(first, second));
        when(exams.findByLectureItemIdIn(any())).thenReturn(List.of(open, hidden));
        when(progress.examTries(eq(student.getId()), any(), any())).thenReturn(List.of(
                new Object[]{first.getId(), 2L, 1L, 1L}, new Object[]{second.getId(), 1L, 1L, 1L}));

        List<CatalogItem> shown = service.lectureContent(student.getId(), l.getId()).items();

        assertThat(shown).extracting(CatalogItem::completed).containsExactly(true, false);
        assertThat(shown).extracting(CatalogItem::attempts_used).containsExactly(2L, 1L);
        assertThat(shown).extracting(CatalogItem::blocked).containsExactly(false, false);
    }

    @Test
    void anExamStillBeingTakenHoldsWhatIsAfterIt() {
        Lecture l = lecture(course("online"), "75");
        when(enrollments.existsByUserIdAndLectureIdAndStatus(student.getId(), l.getId(), "active")).thenReturn(true);
        LectureItem first = exam(l, 1), second = exam(l, 2);
        Exam a = details(first), b = details(second);
        when(items.findByLectureIdAndPublishedAtIsNotNullOrderBySortOrderAsc(l.getId())).thenReturn(List.of(first, second));
        when(exams.findByLectureItemIdIn(any())).thenReturn(List.of(a, b));
        when(progress.examTries(eq(student.getId()), any(), any()))
                .thenReturn(List.<Object[]>of(new Object[]{first.getId(), 1L, 0L, 0L}));

        assertThat(service.lectureContent(student.getId(), l.getId()).items())
                .extracting(CatalogItem::blocked).containsExactly(false, true);
    }

    private static LectureItem exam(Lecture l, int order) {
        LectureItem i = new LectureItem();
        i.setLectureId(l.getId());
        i.setType("exam");
        i.setSortOrder(order);
        i.setPublishedAt(Instant.now());
        return i;
    }

    private static Exam details(LectureItem i) {
        Exam e = new Exam();
        e.setLectureItemId(i.getId());
        e.setName("امتحان");
        return e;
    }
}
