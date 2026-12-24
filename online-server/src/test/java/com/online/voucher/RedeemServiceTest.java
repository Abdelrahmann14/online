package com.online.voucher;

import com.online.catalog.browse.CatalogService;
import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.grade.GradeRepository;
import com.online.catalog.lecture.Lecture;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.enrollment.EnrollmentRepository;
import com.online.offer.repository.OfferLectureRepository;
import com.online.offer.repository.OfferRepository;
import com.online.voucher.VoucherDtos.CheckResult;
import com.online.voucher.entity.Voucher;
import com.online.voucher.repository.VoucherRepository;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RedeemServiceTest {

    private final VoucherRepository vouchers = mock(VoucherRepository.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final LectureRepository lectures = mock(LectureRepository.class);
    private final CourseRepository courses = mock(CourseRepository.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final RedeemRateLimiter limiter = mock(RedeemRateLimiter.class);
    private final RedeemService service = new RedeemService(vouchers, enrollments,
            mock(OfferLectureRepository.class), mock(OfferRepository.class), lectures, courses,
            mock(CatalogService.class), mock(GradeRepository.class), jdbc, limiter);

    private final UUID student = UUID.randomUUID();

    private static Voucher birthdayCode(String status) {
        Voucher v = new Voucher();
        v.setCode("BDAYCODE23");
        v.setTargetType("grade");
        v.setGradeId(UUID.randomUUID());
        v.setStatus(status);
        v.setCreatedBy(VoucherService.BIRTHDAY_ACTOR);
        return v;
    }

    private void giftBelongsToStudent(boolean yes) {
        when(jdbc.queryForObject(contains("birthday_gift"), any(SqlParameterSource.class), eq(Boolean.class)))
                .thenReturn(yes);
    }

    @Test
    void someoneElsesBirthdayCodeReadsExactlyLikeAWrongCode() {
        when(vouchers.findByCode("BDAYCODE23")).thenReturn(Optional.of(birthdayCode("unused")));
        giftBelongsToStudent(false);

        assertThatThrownBy(() -> service.check(student, " bdaycode23 "))
                .isInstanceOf(ResourceNotFoundException.class).hasMessage("الكود غير صالح");
        verify(limiter).recordFailure(student);
    }

    @Test
    void someoneElsesUsedBirthdayCodeDoesNotSayItWasUsed() {
        Voucher v = birthdayCode("used");
        when(vouchers.findByCodeForUpdate("BDAYCODE23")).thenReturn(Optional.of(v));
        giftBelongsToStudent(false);

        assertThatThrownBy(() -> service.redeem(student, "BDAYCODE23"))
                .isInstanceOf(ResourceNotFoundException.class).hasMessage("الكود غير صالح");
        verify(vouchers, never()).save(any());
    }

    @Test
    void theStudentWhoseBoxHeldItCanUseTheirBirthdayCode() {
        when(vouchers.findByCode("BDAYCODE23")).thenReturn(Optional.of(birthdayCode("unused")));
        giftBelongsToStudent(true);

        CheckResult r = service.check(student, "BDAYCODE23");

        assertThat(r.target_type()).isEqualTo("grade");
        verify(limiter, never()).recordFailure(any());
    }

    @Test
    void aStaffCodeNeedsNoOwner() {
        Voucher v = birthdayCode("unused");
        v.setCreatedBy(UUID.randomUUID().toString());
        when(vouchers.findByCode("BDAYCODE23")).thenReturn(Optional.of(v));

        service.check(student, "BDAYCODE23");

        verify(jdbc, never()).queryForObject(anyString(), any(SqlParameterSource.class), eq(Boolean.class));
    }

    @Test
    void aLectureCodeForALectureTheStudentHasIsRefusedUnspent() {
        UUID lectureId = UUID.randomUUID();
        UUID courseId = UUID.randomUUID();
        Voucher v = new Voucher();
        v.setCode("LECTURE234");
        v.setTargetType("lecture");
        v.setLectureId(lectureId);
        v.setCreatedBy(UUID.randomUUID().toString());
        Lecture l = new Lecture();
        l.setCourseId(courseId);
        Course c = new Course();
        c.setGradeId(UUID.randomUUID());
        when(vouchers.findByCodeForUpdate("LECTURE234")).thenReturn(Optional.of(v));
        when(lectures.findById(lectureId)).thenReturn(Optional.of(l));
        when(courses.findById(courseId)).thenReturn(Optional.of(c));
        when(enrollments.existsByUserIdAndLectureIdAndStatus(student, lectureId, "active")).thenReturn(true);

        assertThatThrownBy(() -> service.redeem(student, "LECTURE234"))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessage("لديك هذه المحاضرة بالفعل. لم يتم استخدام الكود، ويمكنك إعطاؤه لشخص آخر");
        assertThat(v.getStatus()).isEqualTo("unused");
        verify(vouchers, never()).save(any());
        verify(enrollments, never()).save(any());

        // The student's account is locked before the code is even looked up.
        InOrder order = inOrder(jdbc, vouchers);
        order.verify(jdbc).queryForList(contains("for no key update"), any(SqlParameterSource.class));
        order.verify(vouchers).findByCodeForUpdate("LECTURE234");
    }
}
