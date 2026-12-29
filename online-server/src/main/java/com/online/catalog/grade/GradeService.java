package com.online.catalog.grade;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.common.exception.ResourceNotFoundException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** Super-admin management of grades/stages. Applies platform-wide. */
@Service
public class GradeService {

    public record GradeBody(
            @NotBlank(message = "اسم الصف مطلوب")
            @Size(max = 120, message = "اسم الصف طويل جداً (120 حرفاً كحد أقصى)") String label_ar,
            @Size(max = 120, message = "اسم المرحلة طويل جداً (120 حرفاً كحد أقصى)") String stage,
            @NotNull(message = "حدّد هل الصف ظاهر") Boolean active
    ) {}

    public record ReorderBody(@NotNull(message = "الترتيب مطلوب") List<UUID> ids) {}

    /** A grade with how much points at it (drives the delete warning); requests: signups not accepted yet. */
    public record GradeAdmin(UUID id, String label_ar, String stage, int sort_order, boolean active,
                             long courses, long offers, long students, long requests) {}

    private final GradeRepository grades;

    @PersistenceContext
    private EntityManager em;

    public GradeService(GradeRepository grades) {
        this.grades = grades;
    }

    @Transactional(readOnly = true)
    public List<GradeAdmin> list() {
        Map<UUID, Long> courses = counts("select grade_id, count(*) from course group by grade_id");
        Map<UUID, Long> offers = counts("select grade_id, count(*) from offer group by grade_id");
        Map<UUID, Long> students = counts("""
                select grade_id, count(*) from app_user
                where grade_id is not null and status in ('active', 'inactive') group by grade_id""");
        Map<UUID, Long> requests = counts("""
                select grade_id, count(*) from app_user
                where grade_id is not null and status in ('pending', 'rejected') group by grade_id""");
        return grades.findAllByOrderBySortOrderAsc().stream()
                .map(g -> new GradeAdmin(g.getId(), g.getLabelAr(), g.getStage(), g.getSortOrder(), g.isActive(),
                        courses.getOrDefault(g.getId(), 0L), offers.getOrDefault(g.getId(), 0L),
                        students.getOrDefault(g.getId(), 0L), requests.getOrDefault(g.getId(), 0L)))
                .toList();
    }

    @Transactional
    public GradeDto create(GradeBody body) {
        String label = clean(body.label_ar());
        lockOrder();
        ensureUniqueLabel(label, null);
        Grade g = new Grade();
        g.setLabelAr(label);
        g.setStage(clean(body.stage()));
        g.setActive(Boolean.TRUE.equals(body.active()));
        g.setSortOrder(grades.findAll().stream().mapToInt(Grade::getSortOrder).max().orElse(0) + 1);
        return GradeDto.of(grades.save(g));
    }

    @Transactional
    public GradeDto update(UUID id, GradeBody body) {
        Grade g = load(id);
        String label = clean(body.label_ar());
        ensureUniqueLabel(label, id);
        g.setLabelAr(label);
        g.setStage(clean(body.stage()));
        g.setActive(Boolean.TRUE.equals(body.active()));
        return GradeDto.of(grades.save(g));
    }

    /**
     * Refused while courses, offers or times of the schedule belong to the grade
     * (they would be orphaned), or while grade codes / grade code batches name it (a grade
     * code without its grade is invalid). Students and lecture/offer codes
     * pointing at it are detached (grade set empty).
     */
    @Transactional
    public void delete(UUID id) {
        Grade g = load(id);
        long courses = count("select count(*) from course where grade_id = ?1", id);
        long offers = count("select count(*) from offer where grade_id = ?1", id);
        long times = count("select count(*) from center_time where grade_id = ?1", id);
        if (courses > 0 || offers > 0 || times > 0) {
            String uses = Stream.of(courses > 0 ? "بكورسات (" + courses + ")" : "", offers > 0 ? "بعروض (" + offers + ")" : "",
                    times > 0 ? "بمواعيد في الجدول (" + times + ")" : "").filter(u -> !u.isEmpty()).collect(Collectors.joining(" و"));
            throw new BusinessRuleException("لا يمكن حذف «" + g.getLabelAr() + "» لأنه مرتبط " + uses
                    + ". انقلها إلى صف آخر أو أخفِ الصف بدلًا من حذفه");
        }
        long gradeCodes = count("select count(*) from voucher where target_type = 'grade' and grade_id = ?1", id)
                + count("select count(*) from voucher_batch where target_type = 'grade' and grade_id = ?1", id);
        if (gradeCodes > 0) {
            throw new BusinessRuleException("لا يمكن حذف صف مرتبط بأكواد. أخفِ الصف بدلًا من حذفه");
        }
        for (String table : List.of("app_user", "voucher", "voucher_batch")) {
            em.createNativeQuery("update " + table + " set grade_id = null where grade_id = ?1")
                    .setParameter(1, id).executeUpdate();
        }
        grades.delete(g);
    }

    @Transactional
    public List<GradeAdmin> reorder(List<UUID> ids) {
        lockOrder();
        Map<UUID, Grade> all = grades.findAll().stream().collect(Collectors.toMap(Grade::getId, Function.identity()));
        if (ids.size() != all.size() || !all.keySet().equals(new HashSet<>(ids))) {
            throw new BusinessRuleException("قائمة الترتيب لا تطابق الصفوف الحالية. حدّث الصفحة وحاول من جديد");
        }
        for (int i = 0; i < ids.size(); i++) all.get(ids.get(i)).setSortOrder(i + 1);
        grades.saveAll(all.values());
        return list();
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    private Grade load(UUID id) {
        return grades.findById(id).orElseThrow(() -> new ResourceNotFoundException("الصف غير موجود"));
    }

    /** Two orders saved at once go one after the other; a new grade never takes a place already taken. */
    private void lockOrder() {
        em.createNativeQuery("select count(*) from pg_advisory_xact_lock(hashtext('grade-order'))").getSingleResult();
    }

    private void ensureUniqueLabel(String label, UUID self) {
        boolean taken = grades.findAll().stream()
                .anyMatch(o -> !o.getId().equals(self) && o.getLabelAr().equalsIgnoreCase(label));
        if (taken) throw new FieldValidationException(HttpStatus.CONFLICT, "label_ar", "يوجد صف بنفس الاسم");
    }

    private Map<UUID, Long> counts(String sql) {
        Map<UUID, Long> out = new HashMap<>();
        for (Object row : em.createNativeQuery(sql).getResultList()) {
            Object[] r = (Object[]) row;
            out.put((UUID) r[0], ((Number) r[1]).longValue());
        }
        return out;
    }

    private long count(String sql, UUID id) {
        return ((Number) em.createNativeQuery(sql).setParameter(1, id).getSingleResult()).longValue();
    }

    private static String clean(String s) {
        if (s == null) return null;
        String t = s.trim().replaceAll("\\s+", " ");
        return t.isEmpty() ? null : t;
    }
}
