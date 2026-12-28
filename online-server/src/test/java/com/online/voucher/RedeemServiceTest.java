package com.online.voucher;

import com.online.catalog.browse.CatalogService;
import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.grade.GradeRepository;
import com.online.catalog.lecture.Lecture;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.exception.TooManyAttemptsException;
import com.online.enrollment.Enrollment;
import com.online.enrollment.EnrollmentRepository;
import com.online.offer.OfferAccess;
import com.online.offer.repository.OfferLectureRepository;
import com.online.offer.repository.OfferRepository;
import com.online.voucher.VoucherDtos.CheckResult;
import com.online.voucher.entity.Voucher;
import com.online.voucher.repository.VoucherRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.math.BigDecimal;
import java.time.Instant;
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
    private final OfferAccess offerAccess = mock(OfferAccess.class);
    private final OfferLectureRepository offerLectures = mock(OfferLectureRepository.class);
    private final RedeemService service = new RedeemService(vouchers, enrollments,
            offerLectures, mock(OfferRepository.class), lectures, courses,
            mock(CatalogService.class), mock(GradeRepository.class), jdbc, limiter, offerAccess);

    private final UUID student = UUID.randomUUID();

    @BeforeEach
    void triesLeft() {
        when(limiter.tryAcquire(student)).thenReturn(true);
    }

    /** A lecture of a course of this type and price, both visible to students. */
    private Lecture lecture(String courseType, String price) {
        Course c = new Course();
        c.setGradeId(UUID.randomUUID());
        c.setType(courseType);
        Lecture l = new Lecture();
        l.setCourseId(c.getId());
        l.setPrice(new BigDecimal(price));
        when(lectures.findById(l.getId())).thenReturn(Optional.of(l));
        when(courses.findById(c.getId())).thenReturn(Optional.of(c));
        return l;
    }

    private Voucher staffCode(String type, String code) {
        Voucher v = new Voucher();
        v.setCode(code);
        v.setTargetType(type);
        v.setCreatedBy(UUID.randomUUID().toString());
        when(vouchers.findByCodeForUpdate(code)).thenReturn(Optional.of(v));
        when(vouchers.findByCode(code)).thenReturn(Optional.of(v));
        when(vouchers.findById(v.getId())).thenReturn(Optional.of(v));
        return v;
    }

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
        verify(limiter, never()).release(any()); // the try stays counted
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
        verify(limiter).release(student);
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

    @Test
    void aCenterLectureOpensForFreeWhateverItsPriceAndLeavesTheCodeAlone() {
        Lecture l = lecture("center", "60");
        Voucher v = staffCode("grade", "GRADECODE2");

        var r = service.buyLecture(student, l.getId(), "GRADECODE2");

        assertThat(r.target_type()).isEqualTo("free");
        assertThat(r.enrolled_lectures()).isEqualTo(1);
        assertThat(v.getStatus()).isEqualTo("unused");
        verify(enrollments).save(any(Enrollment.class));
        verify(vouchers, never()).save(any());
    }

    @Test
    void aGradeCodeOpensTheOnePaidLectureItWasGivenFor() {
        Lecture l = lecture("online", "50");
        Voucher v = staffCode("grade", "GRADECODE2");
        v.setGradeId(courses.findById(l.getCourseId()).orElseThrow().getGradeId());

        var r = service.buyLecture(student, l.getId(), " gradecode2 ");

        assertThat(r.enrolled_lectures()).isEqualTo(1);
        assertThat(r.lecture_ids()).containsExactly(l.getId());
        assertThat(v.getStatus()).isEqualTo("used");
        assertThat(v.getRedeemedBy()).isEqualTo(student);
        assertThat(v.getUsedLectureId()).isEqualTo(l.getId());
    }

    @Test
    void aGradeCodeOfAnotherGradeIsRefusedUnspent() {
        Lecture l = lecture("online", "50");
        Voucher v = staffCode("grade", "GRADECODE2");
        v.setGradeId(UUID.randomUUID());

        assertThatThrownBy(() -> service.buyLecture(student, l.getId(), "GRADECODE2"))
                .isInstanceOf(BusinessRuleException.class).hasMessage("هذا الكود ليس لصف هذه الحصة");
        assertThat(v.getStatus()).isEqualTo("unused");
        verify(enrollments, never()).save(any());
    }

    @Test
    void anOlderLectureCodeIsNotWastedOnALectureThatIsFreeNow() {
        for (Lecture l : new Lecture[]{lecture("online", "0"), lecture("center", "60")}) {
            Voucher v = staffCode("lecture", "LECTURE234");
            v.setLectureId(l.getId());

            assertThatThrownBy(() -> service.redeem(student, "LECTURE234"))
                    .isInstanceOf(BusinessRuleException.class).hasMessageContaining("لم يتم استخدام الكود");
            assertThat(v.getStatus()).isEqualTo("unused");
        }
        verify(enrollments, never()).save(any());
    }

    @Test
    void theSameCodeSentAgainForTheLectureItOpenedIsAnsweredAsTheFirstTime() {
        Lecture l = lecture("online", "50");
        Voucher spent = staffCode("grade", "GRADECODE2");
        Enrollment e = new Enrollment();
        e.setVoucherId(spent.getId());
        when(enrollments.existsByUserIdAndLectureIdAndStatus(student, l.getId(), "active")).thenReturn(true);
        when(enrollments.findByUserIdAndLectureId(student, l.getId())).thenReturn(Optional.of(e));

        assertThat(service.buyLecture(student, l.getId(), "GRADECODE2").enrolled_lectures()).isEqualTo(1);
        // Any other code: the lecture was there already, and that code is still good.
        assertThat(service.buyLecture(student, l.getId(), "OTHERCODE2").enrolled_lectures()).isZero();
        verify(vouchers, never()).save(any());
    }

    @Test
    void aLectureTakenBackIsBoughtAgainWithANewCodeFromToday() {
        Lecture l = lecture("online", "50");
        Voucher v = staffCode("grade", "GRADECODE2");
        v.setGradeId(courses.findById(l.getCourseId()).orElseThrow().getGradeId());
        Enrollment old = new Enrollment();
        old.setStatus("revoked");
        old.setSource("manual");
        old.setGrantedBy("staff-1");
        old.setRevokedBy("staff-2");
        old.setCreatedAt(Instant.parse("2026-10-01T10:00:00Z"));
        when(enrollments.findByUserIdAndLectureId(student, l.getId())).thenReturn(Optional.of(old));

        assertThat(service.buyLecture(student, l.getId(), "GRADECODE2").enrolled_lectures()).isEqualTo(1);

        assertThat(old.getStatus()).isEqualTo("active");
        assertThat(old.getSource()).isEqualTo("voucher");
        assertThat(old.getVoucherId()).isEqualTo(v.getId());
        assertThat(old.getGrantedBy()).isNull();
        assertThat(old.getRevokedBy()).isEqualTo("staff-2"); // that it was taken back once stays known
        assertThat(old.getCreatedAt()).isAfter(Instant.now().minusSeconds(60));
    }

    @Test
    void aFreeLectureThatLeftTheirOfferCanBeOpenedAgainButNotOneStaffTookBack() {
        Lecture l = lecture("online", "0");
        Enrollment old = new Enrollment();
        old.setStatus("revoked");
        old.setSource("offer");
        old.setVoucherId(UUID.randomUUID());
        old.setRevokedBy(Enrollment.OFFER_ACTOR);
        when(enrollments.findByUserIdAndLectureId(student, l.getId())).thenReturn(Optional.of(old));

        assertThat(service.buyLecture(student, l.getId(), null).target_type()).isEqualTo("free");
        assertThat(old.getStatus()).isEqualTo("active");
        assertThat(old.getSource()).isEqualTo("manual"); // theirs now, whatever the offer holds later
        assertThat(old.getVoucherId()).isNull();

        old.setStatus("revoked");
        old.setRevokedBy(UUID.randomUUID().toString());
        assertThatThrownBy(() -> service.buyLecture(student, l.getId(), null)).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void anOffersContentsAreHeldBeforeTheyAreRead() {
        Lecture l = lecture("online", "50");
        staffCode("offer", "OFFERCODE2").setOfferId(UUID.randomUUID());

        // The offer does not hold this lecture: refused, unspent.
        assertThatThrownBy(() -> service.buyLecture(student, l.getId(), "OFFERCODE2"))
                .isInstanceOf(BusinessRuleException.class);

        InOrder order = inOrder(offerAccess, offerLectures);
        order.verify(offerAccess).holdContents();
        order.verify(offerLectures).findByOfferId(any());
    }

    @Test
    void aStudentsOwnUsedCodeSaysSoAndIsNoWrongGuess() {
        Voucher v = staffCode("offer", "OFFERCODE2");
        v.setStatus("used");
        v.setRedeemedBy(student);

        assertThatThrownBy(() -> service.check(student, "OFFERCODE2"))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("استخدمت هذا الكود من قبل");
        verify(limiter).release(student);
    }

    @Test
    void whenNoTryIsLeftTheCodeIsNotEvenLookedUp() {
        when(limiter.tryAcquire(student)).thenReturn(false);

        assertThatThrownBy(() -> service.check(student, "GRADECODE2")).isInstanceOf(TooManyAttemptsException.class);
        verify(vouchers, never()).findByCode(any());
    }

    @Test
    void aCodeIsReadHoweverItWasTypedOrPasted() {
        // Direction marks from an Arabic chat, spaces, dashes, small letters, Arabic digits.
        assertThat(RedeemService.normalize("\u200Fabcde-fgh\u066223\u202C \n")).isEqualTo("ABCDEFGH223");
        assertThat(RedeemService.normalize("\u0000")).isEmpty();
    }
}
