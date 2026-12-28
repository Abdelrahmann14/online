package com.online.voucher;

import com.online.catalog.browse.CatalogService;
import com.online.catalog.course.Course;
import com.online.catalog.course.CourseRepository;
import com.online.catalog.lecture.Lecture;
import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.offer.OfferAccess;
import com.online.offer.entity.Offer;
import com.online.offer.repository.OfferRepository;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.exception.TooManyAttemptsException;
import com.online.common.util.PhoneNumbers;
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
import java.util.Locale;
import java.util.UUID;

@Service
public class RedeemService {

    /** voucher.code's width: nothing longer can be a code. */
    private static final int MAX_CODE = 40;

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
    private final OfferAccess offerAccess;

    public RedeemService(VoucherRepository vouchers, EnrollmentRepository enrollments,
                         OfferLectureRepository offerLectures, OfferRepository offers,
                         LectureRepository lectures, CourseRepository courses, CatalogService catalog,
                         GradeRepository grades, NamedParameterJdbcTemplate jdbc, RedeemRateLimiter limiter,
                         OfferAccess offerAccess) {
        this.limiter = limiter;
        this.offerAccess = offerAccess;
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
     * re-enroll a no-op. An offer code makes the student a buyer of the offer: every
     * lecture in it opens now, and its later changes reach them too (OfferAccess).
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
        requireWorthSpending(userId, v);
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
            requireWorthSpending(userId, v);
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
     * "شراء" on one lecture of a course page. A free lecture (price 0, or any
     * lecture of a center course) opens at once, and a code sent with it stays
     * unspent; a paid one needs a code that covers THIS lecture (its own code,
     * or an offer that bundles it). A code for something else is refused unspent.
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
            return new RedeemResult("lecture", openedByThisCode(userId, lectureId, rawCode) ? 1 : 0, null,
                    List.of(lectureId));
        }
        if (isFree(l, c)) {
            enroll(userId, lectureId, "manual", null);
            return new RedeemResult("free", 1, null, List.of(lectureId));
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

    /**
     * The same code sent again for the lecture it already opened (the first
     * answer was lost on a weak line): it is answered as the first time, not
     * as "you have it, the code is unspent".
     */
    private boolean openedByThisCode(UUID userId, UUID lectureId, String rawCode) {
        if (rawCode == null || rawCode.isBlank()) return false;
        return enrollments.findByUserIdAndLectureId(userId, lectureId)
                .map(Enrollment::getVoucherId)
                .flatMap(vouchers::findById)
                .filter(v -> v.getCode().equals(normalize(rawCode)))
                .isPresent();
    }

    /** Free for everyone: price 0, or a lecture of a center course (always free, whatever its price field says). */
    private static boolean isFree(Lecture l, Course c) {
        return "center".equals(c.getType()) || l.getPrice() == null || l.getPrice().signum() <= 0;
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
            List<UUID> bundle = offerLectures.findByOfferId(v.getOfferId()).stream()
                    .map(OfferLecture::getLectureId).toList();
            int count = 0;
            for (UUID lectureId : bundle) {
                if (enroll(userId, lectureId, "offer", v.getId())) count++;
            }
            enrolled = count;
            String name = offers.findById(v.getOfferId()).map(o -> o.getName().strip()).orElse(null);
            return new RedeemResult(v.getTargetType(), enrolled, name, bundle);
        }
        return new RedeemResult(v.getTargetType(), enrolled, null, List.of(v.getUsedLectureId()));
    }

    /**
     * Look the code up (row-locked when it is about to be spent). A wrong,
     * stopped or already-used code counts against the student's guessing limit.
     */
    private Voucher findUnused(UUID userId, String rawCode, boolean forUpdate) {
        if (!limiter.tryAcquire(userId)) {
            throw new TooManyAttemptsException("محاولات كثيرة بأكواد غير صحيحة. انتظر قليلًا، ثم حاول مرة أخرى");
        }
        boolean wrong = false;
        try {
            String code = normalize(rawCode);
            Voucher v = code.isEmpty() || code.length() > MAX_CODE ? null
                    : (forUpdate ? vouchers.findByCodeForUpdate(code) : vouchers.findByCode(code)).orElse(null);
            // A birthday gift's code works only for the student it was given to; to
            // anyone else it reads exactly like a wrong code (checked before its
            // status, so nothing about it shows).
            if (v == null || (VoucherService.BIRTHDAY_ACTOR.equals(v.getCreatedBy()) && !giftedTo(v, userId))) {
                wrong = true;
                throw new ResourceNotFoundException("الكود غير صالح");
            }
            if ("used".equals(v.getStatus()) && userId.equals(v.getRedeemedBy())) {
                // Not a guess: their own code again (often the first answer got lost on a weak line).
                throw new BusinessRuleException("استخدمت هذا الكود من قبل. ستجد ما فتحه في «محاضراتي»");
            }
            if ("void".equals(v.getStatus())) {
                wrong = true;
                throw new BusinessRuleException(HttpStatus.CONFLICT, "هذا الكود تم إيقافه من الإدارة ولا يمكن استخدامه");
            }
            if (!"unused".equals(v.getStatus())) {
                wrong = true;
                throw new BusinessRuleException(HttpStatus.CONFLICT, "الكود غير صالح أو مستخدم من قبل");
            }
            if (forUpdate && "offer".equals(v.getTargetType())) offerAccess.holdContents();
            return v;
        } finally {
            if (!wrong) limiter.release(userId);
        }
    }

    /**
     * A code as typed or pasted, in the form it is stored: capitals and Latin
     * digits, without spaces, dashes or the invisible direction marks that come
     * along when a code is copied out of an Arabic chat.
     */
    static String normalize(String raw) {
        return PhoneNumbers.asciiDigits(raw).replaceAll("[\\s\\p{Z}\\p{C}\\p{Pd}\u0640]", "").toUpperCase(Locale.ROOT);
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
        if (!available) throw notAvailable();
    }

    private static BusinessRuleException notAvailable() {
        return new BusinessRuleException("هذا المحتوى غير متاح حاليًا");
    }

    /**
     * A lecture or offer code that would open nothing the student has to pay
     * for (they have it already, or what is left is free for everyone) is
     * refused before it is spent, so it is not wasted.
     */
    private void requireWorthSpending(UUID userId, Voucher v) {
        requireAvailable(v);
        if ("lecture".equals(v.getTargetType())) {
            if (enrollments.existsByUserIdAndLectureIdAndStatus(userId, v.getLectureId(), "active")) {
                throw new BusinessRuleException("لديك هذه المحاضرة بالفعل. لم يتم استخدام الكود، ويمكنك إعطاؤه لشخص آخر");
            }
            Lecture l = lectures.findById(v.getLectureId()).orElseThrow();
            if (isFree(l, courses.findById(l.getCourseId()).orElseThrow())) {
                throw new BusinessRuleException("هذه المحاضرة مجانية الآن، ويمكنك فتحها من صفحة الكورس دون كود. لم يتم استخدام الكود");
            }
            return;
        }
        if (!"offer".equals(v.getTargetType())) return;
        Bundle b = jdbc.queryForObject("""
                select count(*) as lectures,
                       count(*) filter (where e.id is null) as missing,
                       count(*) filter (where e.id is null and l.price > 0 and c.type = 'online') as missing_paid
                from offer_lecture ol
                join lecture l on l.id = ol.lecture_id
                join course c on c.id = l.course_id
                left join enrollment e on e.lecture_id = l.id and e.user_id = :u and e.status = 'active'
                where ol.offer_id = :o""",
                new MapSqlParameterSource("u", userId).addValue("o", v.getOfferId()),
                (rs, i) -> new Bundle(rs.getInt("lectures"), rs.getInt("missing"), rs.getInt("missing_paid")));
        if (b.lectures() == 0) throw notAvailable();
        if (b.missing() == 0) {
            throw new BusinessRuleException("لديك كل محاضرات هذا العرض بالفعل. لم يتم استخدام الكود، ويمكنك إعطاؤه لشخص آخر");
        }
        if (b.missingPaid() == 0) {
            throw new BusinessRuleException("ما ينقصك من محاضرات هذا العرض مجاني، ويمكنك فتحه من صفحة الكورس دون كود. لم يتم استخدام الكود");
        }
    }

    /** An offer's lectures, those the student does not have, and those of them that cost money. */
    private record Bundle(int lectures, int missing, int missingPaid) {}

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
     * then becomes its source; a free lecture never undoes the admin's revoke
     * (one that merely left the student's offer is not such a revoke).
     */
    private boolean enroll(UUID userId, UUID lectureId, String source, UUID voucherId) {
        Enrollment existing = enrollments.findByUserIdAndLectureId(userId, lectureId).orElse(null);
        if (existing != null) {
            if ("active".equals(existing.getStatus())) return false; // already has it
            if (voucherId == null && !existing.closedByOffer()) {
                throw new BusinessRuleException(HttpStatus.FORBIDDEN,
                        "أوقفت الإدارة وصولك إلى هذه المحاضرة. تواصل مع المسؤول لاستعادته");
            }
            existing.setStatus("active");
            existing.setSource(source);
            existing.setVoucherId(voucherId);
            existing.setGrantedBy(null);
            // Opened again today: that is its date in «محاضراتي» and in the statistics.
            existing.setCreatedAt(Instant.now());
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
