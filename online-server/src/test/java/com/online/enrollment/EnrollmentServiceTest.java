package com.online.enrollment;

import com.online.catalog.course.CourseRepository;
import com.online.catalog.lecture.LectureRepository;
import com.online.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Giving a lecture by hand and taking it back: who did it stays on the row. */
class EnrollmentServiceTest {

    private static final Instant BOUGHT = Instant.parse("2026-10-01T10:00:00Z");

    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final LectureRepository lectures = mock(LectureRepository.class);
    private final EnrollmentService service =
            new EnrollmentService(enrollments, users, lectures, mock(CourseRepository.class));

    private final UUID student = UUID.randomUUID();
    private final UUID lecture = UUID.randomUUID();

    @BeforeEach
    void bothExist() {
        when(lectures.existsById(lecture)).thenReturn(true);
        when(users.existsById(student)).thenReturn(true);
    }

    private Enrollment row(String source, UUID voucherId, String status) {
        Enrollment e = new Enrollment();
        e.setUserId(student);
        e.setLectureId(lecture);
        e.setSource(source);
        e.setVoucherId(voucherId);
        e.setStatus(status);
        e.setCreatedAt(BOUGHT);
        when(enrollments.findByUserIdAndLectureId(student, lecture)).thenReturn(Optional.of(e));
        when(enrollments.findById(e.getId())).thenReturn(Optional.of(e));
        return e;
    }

    @Test
    void aNewGrantNamesTheStaffMember() {
        when(enrollments.findByUserIdAndLectureId(student, lecture)).thenReturn(Optional.empty());

        service.enrollManual(student, lecture, "staff-1");

        ArgumentCaptor<Enrollment> saved = ArgumentCaptor.forClass(Enrollment.class);
        verify(enrollments).save(saved.capture());
        assertThat(saved.getValue().getSource()).isEqualTo("manual");
        assertThat(saved.getValue().getGrantedBy()).isEqualTo("staff-1");
    }

    @Test
    void takingBackNamesTheFirstWhoDidIt() {
        Enrollment e = row("manual", null, "active");

        service.revoke(e.getId(), "staff-1");
        service.revoke(e.getId(), "staff-2");

        assertThat(e.getStatus()).isEqualTo("revoked");
        assertThat(e.getRevokedBy()).isEqualTo("staff-1");
        assertThat(e.getRevokedAt()).isNotNull();
    }

    @Test
    void givingBackWhatACodePaidForKeepsThePurchase() {
        UUID code = UUID.randomUUID();
        Enrollment e = row("voucher", code, "revoked");

        service.enrollManual(student, lecture, "staff-1");

        assertThat(e.getStatus()).isEqualTo("active");
        assertThat(e.getSource()).isEqualTo("voucher");
        assertThat(e.getVoucherId()).isEqualTo(code);
        assertThat(e.getCreatedAt()).isEqualTo(BOUGHT);
        assertThat(e.getGrantedBy()).isEqualTo("staff-1");
    }

    @Test
    void aLectureThatLeftTheirOfferGivenByHandNoLongerDependsOnTheOffer() {
        Enrollment e = row("offer", UUID.randomUUID(), "revoked");
        e.setRevokedBy(Enrollment.OFFER_ACTOR);

        service.enrollManual(student, lecture, "staff-1");

        assertThat(e.getStatus()).isEqualTo("active");
        assertThat(e.getSource()).isEqualTo("manual");
        assertThat(e.getVoucherId()).isNull();
    }

    @Test
    void aLectureStillInTheirOfferGivenBackStaysPartOfTheOffer() {
        UUID code = UUID.randomUUID();
        Enrollment e = row("offer", code, "revoked");
        when(enrollments.offerHolds(code, lecture)).thenReturn(true);

        service.enrollManual(student, lecture, "staff-1");

        assertThat(e.getSource()).isEqualTo("offer");
        assertThat(e.getVoucherId()).isEqualTo(code);
    }

    @Test
    void theStudentsListNamesWhoClosedEachLectureTheOfferIncluded() {
        UUID staff = UUID.randomUUID();
        Enrollment byOffer = row("offer", UUID.randomUUID(), "revoked");
        byOffer.setRevokedBy(Enrollment.OFFER_ACTOR);
        Enrollment byStaff = row("manual", null, "revoked");
        byStaff.setRevokedBy(staff.toString()); // an account deleted since
        when(enrollments.findByUserIdOrderByCreatedAtDesc(student)).thenReturn(java.util.List.of(byOffer, byStaff));

        assertThat(service.memberLectures(student)).extracting(EnrollmentDtos.MemberLecture::revoked_by_name)
                .containsExactly("تعديل محتوى العرض", "حساب محذوف");
    }

    @Test
    void anActiveLectureIsLeftAsItIs() {
        Enrollment e = row("voucher", UUID.randomUUID(), "active");

        service.enrollManual(student, lecture, "staff-1");

        assertThat(e.getGrantedBy()).isNull();
        verify(enrollments, never()).save(any());
    }
}
