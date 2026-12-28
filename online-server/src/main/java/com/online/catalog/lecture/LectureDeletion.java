package com.online.catalog.lecture;

import com.online.catalog.material.MaterialService;
import com.online.common.exception.BusinessRuleException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * Deleting a lecture, alone or with its course, cascades (DB FKs) to its items,
 * files and enrollments, and through the items to students' attempts, notes and
 * questions. So it is refused while any of its lectures
 * <ul>
 *   <li>has codes or code batches, or a code of any type was spent on it;</li>
 *   <li>is open for a student;</li>
 *   <li>is in an offer (what the offer sells would shrink without a word);</li>
 *   <li>holds work of a student whose access was taken back: giving it again
 *       brings that work back, deleting would not (the same rule as one item).</li>
 * </ul>
 * Staff hide it instead.
 */
@Component
public class LectureDeletion {

    private final NamedParameterJdbcTemplate jdbc;
    private final MaterialService materials;

    public LectureDeletion(NamedParameterJdbcTemplate jdbc, MaterialService materials) {
        this.jdbc = jdbc;
        this.materials = materials;
    }

    /**
     * To be called in the deleting transaction, before the delete. The lectures
     * stay locked until it ends: a student buying one at this moment either
     * finished and is seen here, or waits, finds no lecture and keeps the code.
     *
     * @param course whether they go with their whole course (for the wording)
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void prepare(List<UUID> lectureIds, boolean course) {
        if (lectureIds.isEmpty()) return;
        MapSqlParameterSource ids = new MapSqlParameterSource("ids", lectureIds);
        jdbc.queryForList("select id from lecture where id in (:ids) order by id for update", ids);
        Ties ties = jdbc.queryForObject("""
                select (select count(*) from voucher where lecture_id in (:ids))
                     + (select count(*) from voucher where used_lecture_id in (:ids))
                     + (select count(*) from voucher_batch where lecture_id in (:ids)) > 0 as codes,
                       exists (select 1 from enrollment where lecture_id in (:ids) and status = 'active') as students,
                       (select string_agg(distinct '«' || trim(o.name) || '»', '، ')
                        from offer_lecture ol join offer o on o.id = ol.offer_id
                        where ol.lecture_id in (:ids)) as offers,
                       exists (select 1 from lecture_item i where i.lecture_id in (:ids) and (
                               exists (select 1 from quiz_attempt a where a.exam_item_id = i.id)
                            or exists (select 1 from video_view w where w.video_item_id = i.id)
                            or exists (select 1 from video_completion d where d.video_item_id = i.id)
                            or exists (select 1 from video_note n where n.video_item_id = i.id)
                            or exists (select 1 from video_comment q where q.video_item_id = i.id))) as work""",
                ids, (rs, n) -> new Ties(rs.getBoolean("codes"), rs.getBoolean("students"),
                        rs.getString("offers"), rs.getBoolean("work")));
        refuse(ties, course);
        materials.deleteFilesOf(lectureIds);
    }

    /** What still points at the lectures; {@code offers}: their names, null = none. */
    record Ties(boolean codes, boolean students, String offers, boolean work) {}

    static void refuse(Ties t, boolean course) {
        String why = t.codes() ? (course ? "كورس مرتبط بأكواد" : "محاضرة مرتبطة بأكواد")
                : t.students() ? (course ? "كورس فيه طلاب مشتركون" : "محاضرة فيها طلاب مشتركون")
                : t.offers() != null ? (course ? "كورس له محاضرات في عروض: " : "محاضرة موجودة في عروض: ") + t.offers()
                : t.work() ? (course ? "كورس سبق أن دخله" : "محاضرة سبق أن دخلها") + " طلاب، حتى تبقى نتائجهم وملاحظاتهم وأسئلتهم"
                : null;
        if (why == null) return;
        throw new BusinessRuleException("لا يمكن حذف " + why + ". " + (t.offers() != null && !t.codes() && !t.students()
                ? "أخرجها من العروض أولًا"
                : course ? "أوقفه بدلًا من حذفه" : "أوقفها بدلًا من حذفها"));
    }
}
