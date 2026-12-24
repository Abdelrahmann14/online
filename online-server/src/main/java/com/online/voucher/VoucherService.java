package com.online.voucher;

import com.online.catalog.lecture.LectureRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.offer.repository.OfferRepository;
import com.online.voucher.VoucherDtos.BatchSummary;
import com.online.voucher.VoucherDtos.GenerateRequest;
import com.online.voucher.VoucherDtos.GenerateResult;
import com.online.voucher.VoucherDtos.VoucherAudit;
import com.online.voucher.VoucherDtos.VoucherRow;
import com.online.catalog.grade.GradeRepository;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import com.online.voucher.entity.Voucher;
import com.online.voucher.entity.VoucherBatch;
import com.online.voucher.repository.VoucherBatchRepository;
import com.online.voucher.repository.VoucherRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class VoucherService {

    /** voucher.created_by of a birthday gift's code: it opens only for the student it was given to. */
    public static final String BIRTHDAY_ACTOR = "system:birthday";

    // No ambiguous chars (0/O, 1/I) so codes are easy to read and type.
    private static final char[] ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".toCharArray();
    private static final int CODE_LEN = 10;
    /** Rounds of redrawing codes that already exist before giving up. */
    private static final int CODE_ROUNDS = 12;
    private final SecureRandom random = new SecureRandom();

    private final VoucherRepository vouchers;
    private final VoucherBatchRepository batches;
    private final LectureRepository lectures;
    private final OfferRepository offers;
    private final GradeRepository grades;
    private final NamedParameterJdbcTemplate jdbc;

    public VoucherService(VoucherRepository vouchers, VoucherBatchRepository batches,
                          LectureRepository lectures, OfferRepository offers,
                          GradeRepository grades, NamedParameterJdbcTemplate jdbc) {
        this.vouchers = vouchers;
        this.batches = batches;
        this.lectures = lectures;
        this.offers = offers;
        this.grades = grades;
        this.jdbc = jdbc;
    }

    private static final String AUDIT_SELECT = """
            select v.id, v.code, v.status, v.target_type, v.batch_id, v.created_at, v.redeemed_at, v.redeemed_by,
                   v.voided_at,
                   nullif(trim(coalesce(vu.first_name, '') || ' ' || coalesce(vu.second_name, '')), '') as voided_by_name,
                   g.label_ar                                  as grade_name,
                   coalesce(nullif(trim(coalesce(cu.first_name, '') || ' ' || coalesce(cu.second_name, '')), ''),
                            case when v.created_by = 'system:birthday' then 'هدية عيد ميلاد' end) as created_by_name,
                   nullif(trim(coalesce(ru.first_name, '') || ' ' || coalesce(ru.second_name, '')), '') as redeemed_by_name,
                   ru.phone                                    as redeemed_by_phone,
                   ul.name as lecture_name, uc.name as course_name, o.name as offer_name
            from voucher v
            left join lecture ul  on ul.id = coalesce(v.used_lecture_id, v.lecture_id)
            left join course uc   on uc.id = ul.course_id
            left join offer o     on o.id = v.offer_id
            left join grade g     on g.id = coalesce(v.grade_id, uc.grade_id, o.grade_id)
            left join app_user cu on cu.id::text = v.created_by
            left join app_user ru on ru.id = v.redeemed_by
            left join app_user vu on vu.id::text = v.voided_by
            """;

    private static VoucherAudit auditRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        java.sql.Timestamp ra = rs.getTimestamp("redeemed_at");
        java.sql.Timestamp va = rs.getTimestamp("voided_at");
        return new VoucherAudit(
                rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("status"),
                rs.getString("target_type"), rs.getObject("batch_id", UUID.class),
                rs.getString("grade_name"),
                rs.getString("created_by_name"), rs.getTimestamp("created_at").toInstant(),
                rs.getObject("redeemed_by", UUID.class), rs.getString("redeemed_by_name"), rs.getString("redeemed_by_phone"),
                ra == null ? null : ra.toInstant(),
                rs.getString("lecture_name"), rs.getString("course_name"), rs.getString("offer_name"),
                va == null ? null : va.toInstant(), rs.getString("voided_by_name"));
    }

    /** Code history, newest first: search by code / student name / phone, filter by status, grade, creator,
     *  offer, batch and creation day range. */
    @Transactional(readOnly = true)
    public org.springframework.data.domain.Page<VoucherAudit> audit(CodeFilter f, org.springframework.data.domain.Pageable page) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        String where = where(f, p);
        long total = jdbc.queryForObject("select count(*) from (" + AUDIT_SELECT + where + ") x", p, Long.class);
        p.addValue("limit", page.getPageSize()).addValue("offset", page.getOffset());
        List<VoucherAudit> rows = jdbc.query(AUDIT_SELECT + where + " order by coalesce(v.redeemed_at, v.voided_at, v.created_at) desc, v.code limit :limit offset :offset",
                p, (rs, i) -> auditRow(rs));
        return new org.springframework.data.domain.PageImpl<>(rows, page, total);
    }

    /** The history's filters; from/to = creation instants [from, to). Every field optional. */
    public record CodeFilter(String q, String status, UUID gradeId, String createdBy, UUID offerId, UUID batchId,
                             Instant from, Instant to) {}

    private static String where(CodeFilter f, MapSqlParameterSource p) {
        StringBuilder where = new StringBuilder(" where 1=1");
        String q = f.q(), status = f.status(), createdBy = f.createdBy();
        UUID gradeId = f.gradeId(), offerId = f.offerId();
        if (q != null && !q.isBlank()) {
            where.append(" and (v.code ilike :q or ru.phone ilike :q or (coalesce(ru.first_name,'') || ' ' || coalesce(ru.second_name,'')) ilike :q)");
            p.addValue("q", "%" + q.trim() + "%");
        }
        if (status != null && !status.isBlank()) {
            where.append(" and v.status = :status");
            p.addValue("status", status);
        }
        if (gradeId != null) {
            where.append(" and coalesce(v.grade_id, uc.grade_id, o.grade_id) = :grade");
            p.addValue("grade", gradeId);
        }
        if (createdBy != null && !createdBy.isBlank()) {
            where.append(" and v.created_by = :creator");
            p.addValue("creator", createdBy);
        }
        if (offerId != null) {
            where.append(" and v.offer_id = :offer");
            p.addValue("offer", offerId);
        }
        if (f.batchId() != null) {
            where.append(" and v.batch_id = :batch");
            p.addValue("batch", f.batchId());
        }
        if (f.from() != null) {
            where.append(" and v.created_at >= :from");
            p.addValue("from", java.sql.Timestamp.from(f.from()));
        }
        if (f.to() != null) {
            where.append(" and v.created_at < :to");
            p.addValue("to", java.sql.Timestamp.from(f.to()));
        }
        return where.toString();
    }

    /* ── Stopping (voiding) codes ── */

    /** Stops one unused code. A used or already stopped code: 409. */
    @Transactional
    public VoucherAudit voidOne(UUID id, String actor) {
        int n = jdbc.update("update voucher set status = 'void', voided_at = now(), voided_by = :a "
                        + "where id = :id and status = 'unused'",
                new MapSqlParameterSource("id", id).addValue("a", actor));
        if (n == 0) {
            if (!vouchers.existsById(id)) throw new ResourceNotFoundException("الكود غير موجود");
            throw new BusinessRuleException("لا يمكن إيقاف هذا الكود: إما مستخدم أو موقوف من قبل");
        }
        return jdbc.queryForObject(AUDIT_SELECT + " where v.id = :id", new MapSqlParameterSource("id", id),
                (rs, i) -> auditRow(rs));
    }

    /**
     * Stops EVERY unused code matching the filter (server-side, not just the
     * page on screen). {@code expected} is the count the confirm dialog showed:
     * when the matching set changed since (codes used or generated meanwhile),
     * nothing is stopped and the caller is told to look again.
     */
    @Transactional
    public int voidMatching(CodeFilter f, Long expected, String actor) {
        CodeFilter unused = new CodeFilter(f.q(), "unused", f.gradeId(), f.createdBy(), f.offerId(), f.batchId(),
                f.from(), f.to());
        MapSqlParameterSource p = new MapSqlParameterSource("a", actor);
        String ids = "select v.id from (" + AUDIT_SELECT + where(unused, p) + ") v";
        // Lock the matching rows first, so a redeem racing this can't spend one
        // that is being stopped (and the count below is exact).
        List<UUID> matching = jdbc.queryForList("select id from voucher where id in (" + ids + ") for update",
                p, UUID.class);
        if (expected != null && expected != matching.size()) {
            throw new BusinessRuleException("تغيّر عدد الأكواد المطابقة (" + matching.size()
                    + " الآن). راجع القائمة وحاول مرة أخرى");
        }
        if (matching.isEmpty()) return 0;
        return jdbc.update("update voucher set status = 'void', voided_at = now(), voided_by = :a "
                        + "where id in (:ids) and status = 'unused'",
                new MapSqlParameterSource("a", actor).addValue("ids", matching));
    }

    /** Who has generated codes (staff, or the system for birthday gifts), most codes first. */
    @Transactional(readOnly = true)
    public List<VoucherDtos.CodeCreator> creators() {
        return jdbc.query("""
                select v.created_by,
                       coalesce(nullif(trim(coalesce(cu.first_name, '') || ' ' || coalesce(cu.second_name, '')), ''),
                                case when v.created_by = 'system:birthday' then 'هدية عيد ميلاد' end,
                                v.created_by) as name,
                       count(*) as codes
                from voucher v
                left join app_user cu on cu.id::text = v.created_by
                where v.created_by is not null
                group by v.created_by, name
                order by codes desc, name
                """, (rs, i) -> new VoucherDtos.CodeCreator(rs.getString("created_by"), rs.getString("name"), rs.getLong("codes")));
    }

    /** Every code of one batch with its history. */
    @Transactional(readOnly = true)
    public List<VoucherAudit> batchAudit(UUID batchId) {
        return jdbc.query(AUDIT_SELECT + " where v.batch_id = :b order by v.created_at, v.code",
                new MapSqlParameterSource("b", batchId), (rs, i) -> auditRow(rs));
    }

    @Transactional
    public GenerateResult generate(GenerateRequest req, String actor) {
        validateTarget(req);
        VoucherBatch batch = new VoucherBatch();
        boolean grade = "grade".equals(req.target_type());
        boolean offer = "offer".equals(req.target_type());
        // An offer / lecture code belongs to its offer's / lecture's grade (never
        // the grade sent in the request), so lists and filters group it right.
        UUID gradeId = grade ? req.grade_id()
                : offer ? offers.findById(req.offer_id()).map(o -> o.getGradeId()).orElse(null)
                : lectureGrade(req.lecture_id());
        batch.setTargetType(req.target_type());
        batch.setLectureId(grade || offer ? null : req.lecture_id());
        batch.setOfferId(grade ? null : req.offer_id());
        batch.setGradeId(gradeId);
        batch.setAmount(req.amount());
        batch.setCreatedBy(actor);
        // Inserted now: the vouchers below reference it (a plain column, so
        // Hibernate's insert ordering doesn't know they depend on it).
        batches.saveAndFlush(batch);

        List<String> codes = uniqueCodes(req.amount());
        List<Voucher> rows = new ArrayList<>(codes.size());
        // 1 µs apart (the column's precision), so lists ordered by created_at
        // keep the generation order even though all are made in one go.
        Instant start = Instant.now();
        for (String code : codes) {
            Voucher v = new Voucher();
            v.setCreatedAt(start.plus(rows.size(), ChronoUnit.MICROS));
            v.setCode(code);
            v.setTargetType(req.target_type());
            // A grade code names only its grade; the lecture is the student's pick.
            v.setLectureId(grade || offer ? null : req.lecture_id());
            v.setOfferId(grade ? null : req.offer_id());
            v.setGradeId(gradeId);
            v.setBatchId(batch.getId());
            v.setStatus("unused");
            v.setCreatedBy(actor);
            rows.add(v);
        }
        // New entities (Persistable): plain INSERTs, sent in JDBC batches.
        vouchers.saveAll(rows);
        return new GenerateResult(batch.getId(), req.target_type(), req.amount(), codes);
    }

    /** One loose grade code (no batch), issued by the system - e.g. a birthday gift. */
    @Transactional
    public Voucher issueGradeCode(UUID gradeId, String actor) {
        Voucher v = new Voucher();
        v.setCode(uniqueCodes(1).get(0));
        v.setTargetType("grade");
        v.setGradeId(gradeId);
        v.setStatus("unused");
        v.setCreatedBy(actor);
        // Flushed now: callers reference it from plain JDBC in the same transaction.
        return vouchers.saveAndFlush(v);
    }

    @Transactional(readOnly = true)
    public org.springframework.data.domain.Page<BatchSummary> listBatches(org.springframework.data.domain.Pageable page) {
        org.springframework.data.domain.Page<VoucherBatch> rows = batches.findAllByOrderByCreatedAtDesc(page);
        List<UUID> ids = rows.getContent().stream().map(VoucherBatch::getId).toList();
        // One grouped count for the page instead of one query per batch.
        Map<UUID, Long> used = new HashMap<>();
        Map<UUID, Long> voided = new HashMap<>();
        if (!ids.isEmpty()) {
            jdbc.query("select batch_id, count(*) filter (where status = 'used') as used, "
                            + "count(*) filter (where status = 'void') as voided "
                            + "from voucher where batch_id in (:ids) group by batch_id",
                    new MapSqlParameterSource("ids", ids), rs -> {
                        used.put(rs.getObject("batch_id", UUID.class), rs.getLong("used"));
                        voided.put(rs.getObject("batch_id", UUID.class), rs.getLong("voided"));
                    });
        }
        return rows.map(b -> new BatchSummary(b.getId(), b.getTargetType(), b.getLectureId(), b.getOfferId(),
                b.getGradeId(), b.getAmount(), used.getOrDefault(b.getId(), 0L),
                voided.getOrDefault(b.getId(), 0L), b.getCreatedAt()));
    }

    @Transactional(readOnly = true)
    public List<VoucherRow> listBatchVouchers(UUID batchId) {
        return vouchers.findByBatchIdOrderByCreatedAtAsc(batchId).stream()
                .map(v -> new VoucherRow(v.getCode(), v.getStatus(), v.getRedeemedAt()))
                .toList();
    }

    private UUID lectureGrade(UUID lectureId) {
        List<UUID> g = jdbc.queryForList("select c.grade_id from lecture l join course c on c.id = l.course_id where l.id = :l",
                new MapSqlParameterSource("l", lectureId), UUID.class);
        return g.isEmpty() ? null : g.get(0);
    }

    private void validateTarget(GenerateRequest req) {
        if ("grade".equals(req.target_type())) {
            if (req.grade_id() == null || !grades.existsById(req.grade_id())) {
                throw new ResourceNotFoundException("اختر الصف");
            }
        } else if ("lecture".equals(req.target_type())) {
            if (req.lecture_id() == null || !lectures.existsById(req.lecture_id())) {
                throw new ResourceNotFoundException("المحاضرة غير موجودة");
            }
        } else {
            if (req.offer_id() == null || !offers.existsById(req.offer_id())) {
                throw new ResourceNotFoundException("العرض غير موجود");
            }
            Long bundled = jdbc.queryForObject("select count(*) from offer_lecture where offer_id = :o",
                    new MapSqlParameterSource("o", req.offer_id()), Long.class);
            if (bundled == null || bundled == 0) {
                throw new BusinessRuleException("لا توجد محاضرات في هذا العرض. أضف محاضرات أولًا، ثم ولّد الأكواد");
            }
        }
    }

    /**
     * {@code amount} distinct codes that no voucher has yet, in the order drawn.
     * All are drawn in memory and checked with one query; only the ones that
     * already exist are drawn again (and checked again), round after round.
     */
    List<String> uniqueCodes(int amount) {
        Set<String> clean = new LinkedHashSet<>(amount * 2);
        for (int round = 0; round < CODE_ROUNDS; round++) {
            Set<String> drawn = new LinkedHashSet<>();
            while (clean.size() + drawn.size() < amount) {
                String code = randomCode();
                if (!clean.contains(code)) drawn.add(code);
            }
            drawn.removeAll(jdbc.queryForList("select code from voucher where code in (:codes)",
                    new MapSqlParameterSource("codes", drawn), String.class));
            clean.addAll(drawn);
            if (clean.size() == amount) return new ArrayList<>(clean);
        }
        throw new BusinessRuleException("تعذّر توليد كود فريد، حاول مرة أخرى");
    }

    private String randomCode() {
        StringBuilder sb = new StringBuilder(CODE_LEN);
        for (int i = 0; i < CODE_LEN; i++) {
            sb.append(ALPHABET[random.nextInt(ALPHABET.length)]);
        }
        return sb.toString();
    }
}
