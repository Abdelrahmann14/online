package com.online.voucher;

import com.online.catalog.browse.CatalogService;
import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.lecture.Lecture;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.offer.entity.Offer;
import com.online.offer.repository.OfferRepository;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.exception.TooManyAttemptsException;
import com.online.enrollment.Enrollment;
import com.online.enrollment.EnrollmentRepository;
import com.online.offer.entity.OfferLecture;
import com.online.offer.repository.OfferLectureRepository;
import com.online.voucher.VoucherDtos.BuyableLecture;
import com.online.voucher.VoucherDtos.CheckResult;
import com.online.voucher.VoucherDtos.RedeemResult;
import com.online.catalog.grade.GradeRepository;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import com.online.voucher.entity.Voucher;
import com.online.voucher.repository.VoucherRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class RedeemService {

    private final VoucherRepository vouchers;
    private final EnrollmentRepository enrollments;
    private final OfferLectureRepository offerLectures;
    private final OfferRepository offers;
    private final LectureRepository lectures;
    private final CourseRepository courses;
    private final CatalogService catalog;
    private final GradeRepository grades;
    private final NamedParameterJdbcTemplate jdbc;
    private final RedeemRateLimiter limiter;

    public RedeemService(VoucherRepository vouchers, EnrollmentRepository enrollments,
                         OfferLectureRepository offerLectures, OfferRepository offers,
                         LectureRepository lectures, CourseRepository courses, CatalogService catalog,
                         GradeRepository grades, NamedParameterJdbcTemplate jdbc, RedeemRateLimiter limiter) {
        this.limiter = limiter;
        this.grades = grades;
        this.jdbc = jdbc;
        this.vouchers = vouchers;
        this.enrollments = enrollments;
        this.offerLectures = offerLectures;
        this.offers = offers;
        this.lectures = lectures;
        this.courses = courses;
        this.catalog = catalog;
    }

    /**
     * Double-spend-safe: the voucher is row-locked and its unused->used transition
     * happens inside this transaction. Enrollment's UNIQUE(user,lecture) makes a
     * re-enroll a no-op. Offer vouchers fan out to one enrollment per bundled lecture.
     */
    @Transactional
    public RedeemResult redeem(UUID userId, String rawCode) {
        if (rawCode == null || rawCode.isBlank()) {
            throw BusinessRuleException.invalid("أدخل الكود");
        }
        lockStudent(userId);
        Voucher v = findUnused(userId, rawCode, true);
        // A code only works for the student's own grade; checked BEFORE it is
        // spent, so a wrong-grade attempt leaves the code usable.
        catalog.requireOwnGrade(userId, targetGrade(v));
        if ("grade".equals(v.getTargetType())) {
            // A grade code opens the lecture the student picks (see check / buyLecture).
            throw BusinessRuleException.invalid("اختر المحاضرة التي تريد فتحها بهذا الكود");
        }
        requireAvailable(v);
        requireSomethingNew(userId, v);
        return spend(userId, v, null);
    }

    /**
     * Validate a code WITHOUT spending it. For a grade code, list what it can
     * open: paid lectures of active ONLINE courses in the student's grade that
     * the student does not already have (center courses are always free).
     */
    @Transactional(readOnly = true)
    public CheckResult check(UUID userId, String rawCode) {
        if (rawCode == null || rawCode.isBlank()) {
            throw BusinessRuleException.invalid("أدخل الكود");
        }
        Voucher v = findUnused(userId, rawCode, false);
        UUID gradeId = targetGrade(v);
        catalog.requireOwnGrade(userId, gradeId);
        String gradeName = grades.findById(gradeId).map(g -> g.getLabelAr()).orElse(null);
        if (!"grade".equals(v.getTargetType())) {
            requireAvailable(v);
            requireSomethingNew(userId, v);
            return new CheckResult(v.getTargetType(), gradeId, gradeName, List.of());
        }
        List<BuyableLecture> list = jdbc.query("""
                select l.id, l.name, l.price, c.id as course_id, c.name as course_name
                from lecture l
                join course c on c.id = l.course_id
                where c.grade_id = :g and c.status = 'active' and c.type = 'online'
                  and l.status = 'active' and l.price > 0
                  and not exists (select 1 from enrollment e
                                  where e.user_id = :u and e.lecture_id = l.id and e.status = 'active')
                order by c.created_at desc, l.created_at""",
                new MapSqlParameterSource().addValue("g", gradeId).addValue("u", userId),
                (rs, i) -> new BuyableLecture(rs.getObject("id", UUID.class), rs.getString("name"),
                        rs.getBigDecimal("price"), rs.getObject("course_id", UUID.class), rs.getString("course_name")));
        return new CheckResult("grade", gradeId, gradeName, list);
    }

    /**
     * "شراء" on one lecture of a course page. A free lecture opens at once; a
     * paid one needs a code that covers THIS lecture (its own code, or an offer
     * that bundles it). A code for something else is refused unspent.
     */
    @Transactional
    public RedeemResult buyLecture(UUID userId, UUID lectureId, String rawCode) {
        Lecture l = lectures.findById(lectureId)
                .filter(x -> "active".equals(x.getStatus()))
                .orElseThrow(() -> new ResourceNotFoundException("الحصة غير موجودة"));
        Course c = courses.findById(l.getCourseId())
                .filter(x -> "active".equals(x.getStatus()))
                .orElseThrow(() -> new ResourceNotFoundException("الكورس غير موجود"));
        catalog.requireOwnGrade(userId, c.getGradeId());
        // Before the "already has it" check: a second code arriving at the same
        // moment waits here, then sees the lecture open and is left unspent.
        lockStudent(userId);
        if (enrollments.existsByUserIdAndLectureIdAndStatus(userId, lectureId, "active")) {
            return new RedeemResult("lecture", 0); // already bought
        }
        if (l.getPrice() == null || l.getPrice().signum() <= 0) {
            enroll(userId, lectureId, "manual", null);
            return new RedeemResult("free", 1);
        }
        if (rawCode == null || rawCode.isBlank()) {
            throw BusinessRuleException.invalid("أدخل كود الحصة");
        }
        Voucher v = findUnused(userId, rawCode, true);
        boolean covers = switch (v.getTargetType()) {
            case "lecture" -> lectureId.equals(v.getLectureId());
            // Grade codes open any paid lecture of an online course in their grade, never another grade.
            case "grade" -> c.getGradeId().equals(v.getGradeId()) && "online".equals(c.getType());
            default -> offerLectures.findByOfferId(v.getOfferId()).stream().anyMatch(ol -> lectureId.equals(ol.getLectureId()));
        };
        if (!covers) {
            throw new BusinessRuleException("grade".equals(v.getTargetType())
                    ? "هذا الكود ليس لصف هذه الحصة"
                    : "هذا الكود ليس خاصًا بهذه الحصة");
        }
        requireAvailable(v);
        return spend(userId, v, lectureId);
    }

    /** Mark the (locked, unused) code used and grant what it covers. `picked` = the grade code's lecture. */
    private RedeemResult spend(UUID userId, Voucher v, UUID picked) {
        v.setStatus("used");
        v.setRedeemedBy(userId);
        v.setRedeemedAt(Instant.now());
        if ("lecture".equals(v.getTargetType())) v.setUsedLectureId(v.getLectureId());
        else if ("grade".equals(v.getTargetType())) v.setUsedLectureId(picked);
        vouchers.save(v);

        int enrolled;
        if ("grade".equals(v.getTargetType())) {
            enrolled = enroll(userId, picked, "voucher", v.getId()) ? 1 : 0;
        } else if ("lecture".equals(v.getTargetType())) {
            enrolled = enroll(userId, v.getLectureId(), "voucher", v.getId()) ? 1 : 0;
        } else {
            List<OfferLecture> bundle = offerLectures.findByOfferId(v.getOfferId());
            int count = 0;
            for (OfferLecture ol : bundle) {
                if (enroll(userId, ol.getLectureId(), "offer", v.getId())) count++;
            }
            enrolled = count;
            String name = offers.findById(v.getOfferId()).map(o -> o.getName().strip()).orElse(null);
            return new RedeemResult(v.getTargetType(), enrolled, name);
        }
        return new RedeemResult(v.getTargetType(), enrolled);
    }

    /**
     * Look the code up (row-locked when it is about to be spent). A wrong or
     * already-used code counts against the student's guessing limit.
     */
    private Voucher findUnused(UUID userId, String rawCode, boolean forUpdate) {
        if (limiter.isBlocked(userId)) {
            throw new TooManyAttemptsException("محاولات كثيرة بأكواد غير صحيحة. انتظر قليلًا، ثم حاول مرة أخرى");
        }
        String code = rawCode.trim().toUpperCase();
        Optional<Voucher> found = forUpdate ? vouchers.findByCodeForUpdate(code) : vouchers.findByCode(code);
        if (found.isEmpty()) {
            limiter.recordFailure(userId);
            throw new ResourceNotFoundException("الكود غير صالح");
        }
        Voucher v = found.get();
        // A birthday gift's code works only for the student it was given to; to
        // anyone else it reads exactly like a wrong code (checked before its
        // status, so nothing about it shows).
        if (VoucherService.BIRTHDAY_ACTOR.equals(v.getCreatedBy()) && !giftedTo(v, userId)) {
            limiter.recordFailure(userId);
            throw new ResourceNotFoundException("الكود غير صالح");
        }
        if ("void".equals(v.getStatus())) {
            limiter.recordFailure(userId);
            throw new BusinessRuleException(HttpStatus.CONFLICT, "هذا الكود تم إيقافه من الإدارة ولا يمكن استخدامه");
        }
        if (!"unused".equals(v.getStatus())) {
            limiter.recordFailure(userId);
            throw new BusinessRuleException(HttpStatus.CONFLICT, "الكود غير صالح أو مستخدم من قبل");
        }
        return v;
    }

    /** Whether this birthday code is the one this student's gift box holds. */
    private boolean giftedTo(Voucher v, UUID userId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists (select 1 from birthday_gift where voucher_id = :v and user_id = :u)",
                new MapSqlParameterSource("v", v.getId()).addValue("u", userId), Boolean.class));
    }

    /**
     * Serialises one student's spends (row lock on their account, held to
     * commit): two codes sent at once - e.g. for a lecture whose access was
     * revoked - can't both pass the "already has it" checks and both be spent.
     * NO KEY UPDATE: inserts that only reference the account don't wait on it.
     */
    private void lockStudent(UUID userId) {
        jdbc.queryForList("select id from app_user where id = :u for no key update",
                new MapSqlParameterSource("u", userId));
    }

    /**
     * A lecture code needs its lecture AND course active; an offer code needs
     * its offer active. Checked before spending, so the code stays usable.
     * (A grade code's picked lecture is checked in buyLecture.)
     */
    private void requireAvailable(Voucher v) {
        boolean available = switch (v.getTargetType()) {
            case "lecture" -> lectures.findById(v.getLectureId())
                    .filter(l -> "active".equals(l.getStatus()))
                    .flatMap(l -> courses.findById(l.getCourseId()))
                    .filter(c -> "active".equals(c.getStatus()))
                    .isPresent();
            case "offer" -> offers.findById(v.getOfferId())
                    .filter(o -> "active".equals(o.getStatus()))
                    .isPresent();
            default -> true;
        };
        if (!available) {
            throw new BusinessRuleException("هذا المحتوى غير متاح حاليًا");
        }
    }

    /**
     * A lecture or offer code that would open nothing (the student already has
     * its lecture, or every lecture in the offer) is refused before it is
     * spent, so it is not wasted.
     */
    private void requireSomethingNew(UUID userId, Voucher v) {
        if ("lecture".equals(v.getTargetType())) {
            if (enrollments.existsByUserIdAndLectureIdAndStatus(userId, v.getLectureId(), "active")) {
                throw new BusinessRuleException("لديك هذه المحاضرة بالفعل. لم يتم استخدام الكود، ويمكنك إعطاؤه لشخص آخر");
            }
            return;
        }
        if (!"offer".equals(v.getTargetType())) return;
        boolean anyNew = offerLectures.findByOfferId(v.getOfferId()).stream()
                .anyMatch(ol -> !enrollments.existsByUserIdAndLectureIdAndStatus(userId, ol.getLectureId(), "active"));
        if (!anyNew) {
            throw new BusinessRuleException("لديك كل محاضرات هذا العرض بالفعل. لم يتم استخدام الكود، ويمكنك إعطاؤه لشخص آخر");
        }
    }

    private UUID targetGrade(Voucher v) {
        if ("grade".equals(v.getTargetType())) return v.getGradeId();
        if ("lecture".equals(v.getTargetType())) {
            return lectures.findById(v.getLectureId())
                    .flatMap(l -> courses.findById(l.getCourseId()))
                    .map(Course::getGradeId).orElse(null);
        }
        return offers.findById(v.getOfferId()).map(Offer::getGradeId).orElse(null);
    }

    /**
     * Grant access to a lecture. Returns true if it created or reactivated access.
     * A revoked access comes back only with a paid code (voucherId set), which
     * then becomes its source; a free lecture never undoes the admin's revoke.
     */
    private boolean enroll(UUID userId, UUID lectureId, String source, UUID voucherId) {
        Enrollment existing = enrollments.findByUserIdAndLectureId(userId, lectureId).orElse(null);
        if (existing != null) {
            if ("active".equals(existing.getStatus())) return false; // already has it
            if (voucherId == null) {
                throw new BusinessRuleException(HttpStatus.FORBIDDEN,
                        "أوقفت الإدارة وصولك إلى هذه المحاضرة. تواصل مع المسؤول لاستعادته");
            }
            existing.setStatus("active");
            existing.setSource(source);
            existing.setVoucherId(voucherId);
            existing.setUpdatedAt(Instant.now());
            enrollments.save(existing);
            return true;
        }
        Enrollment e = new Enrollment();
        e.setUserId(userId);
        e.setLectureId(lectureId);
        e.setSource(source);
        e.setVoucherId(voucherId);
        e.setStatus("active");
        enrollments.save(e);
        return true;
    }
}
