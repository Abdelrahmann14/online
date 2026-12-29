package com.online.center;

import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.center.CenterDtos.CenterAdmin;
import com.online.center.CenterDtos.CenterBody;
import com.online.center.CenterDtos.CenterFields;
import com.online.center.CenterDtos.PublicCenter;
import com.online.center.CenterDtos.PublicTime;
import com.online.center.CenterDtos.TimeAdmin;
import com.online.center.CenterDtos.TimeBody;
import com.online.center.CenterDtos.TimeFields;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** The centers the teacher teaches in and the weekly times there: managed by staff, shown on the landing page. */
@Service
public class CenterService {

    /** 4:3, like the landing page's pictures of them. */
    static final int PHOTO_WIDTH = 1200;
    static final int PHOTO_HEIGHT = 900;

    /** Every visitor's page loads all of them, so they have an end. */
    static final int MAX_CENTERS = 40;
    static final int MAX_TIMES = 200;

    private static final String CHANGED = "عدّل شخص آخر هذه البيانات بعد أن فتحتها. احفظ مرة أخرى لاعتماد ما كتبته، أو أغلق النافذة لترى تعديله";

    private final CenterRepository centers;
    private final CenterPhotoRepository photos;
    private final CenterTimeRepository times;
    private final GradeRepository grades;
    private final ImageSanitizer sanitizer;
    private final TransactionTemplate tx;

    public CenterService(CenterRepository centers, CenterPhotoRepository photos, CenterTimeRepository times,
                         GradeRepository grades, ImageSanitizer sanitizer, PlatformTransactionManager txManager) {
        this.centers = centers;
        this.photos = photos;
        this.times = times;
        this.grades = grades;
        this.sanitizer = sanitizer;
        this.tx = new TransactionTemplate(txManager);
    }

    // ── landing page ────────────────────────────────────────────────────────

    /** Visible centers in staff's order, each with the times of the grades that are shown. */
    @Transactional(readOnly = true)
    public List<PublicCenter> publicList() {
        List<Grade> shown = grades.findByActiveTrueOrderBySortOrderAsc();
        Map<UUID, Integer> place = new HashMap<>();
        Map<UUID, String> label = new HashMap<>();
        for (Grade g : shown) {
            place.put(g.getId(), place.size());
            label.put(g.getId(), g.getLabelAr());
        }
        Map<UUID, List<PublicTime>> byCenter = times.findAllByOrderByStartMinuteAscCreatedAtAsc().stream()
                .filter(t -> place.containsKey(t.getGradeId()))
                .collect(Collectors.groupingBy(CenterTime::getCenterId, Collectors.mapping(
                        t -> new PublicTime(t.getId(), label.get(t.getGradeId()), place.get(t.getGradeId()), t.dayList(),
                                t.getStartMinute(), t.getEndMinute(), t.getNote()), Collectors.toList())));
        return centers.findByActiveTrueOrderBySortOrderAscCreatedAtAsc().stream()
                .map(c -> new PublicCenter(c.getId(), c.getName(), c.getAddress(), c.getMapUrl(), CenterDtos.version(c),
                        byCenter.getOrDefault(c.getId(), List.of()).stream()
                                .sorted(Comparator.comparingInt(PublicTime::grade_order)).toList()))
                .toList();
    }

    /** Hiding a center hides its photo as well, also from whoever kept its address. */
    @Transactional(readOnly = true)
    public byte[] publicPhoto(UUID id) {
        if (!centers.findById(id).map(Center::isActive).orElse(false)) throw noPhoto();
        return photo(id);
    }

    // ── centers ─────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<CenterAdmin> list() {
        Map<UUID, Long> counts = times.findAll().stream()
                .collect(Collectors.groupingBy(CenterTime::getCenterId, Collectors.counting()));
        return centers.findAllByOrderBySortOrderAscCreatedAtAsc().stream()
                .map(c -> CenterAdmin.of(c, counts.getOrDefault(c.getId(), 0L))).toList();
    }

    /** New centers join at the end. */
    @Transactional
    public CenterAdmin create(CenterBody body) {
        List<Center> all = centers.findAll();
        if (all.size() >= MAX_CENTERS) {
            throw BusinessRuleException.invalid("وصلت السناتر إلى الحد الأقصى، وهو " + MAX_CENTERS + " سنترًا");
        }
        Center c = new Center();
        c.setSortOrder(all.stream().mapToInt(Center::getSortOrder).max().orElse(0) + 1);
        return write(c, clean(body));
    }

    @Transactional
    public CenterAdmin update(UUID id, CenterBody body) {
        Center c = load(id);
        CenterFields now = CenterFields.of(c);
        CenterFields to = clean(body);
        // Saved already (the answer was lost and the form is sent again): nothing of anyone's is undone.
        if (body.seen() != null && !now.equals(to) && !now.equals(body.seen())) throw new BusinessRuleException(CHANGED);
        return write(c, to);
    }

    /** The switch alone, so it never brings back words a colleague has changed since. */
    @Transactional
    public CenterAdmin setActive(UUID id, boolean active) {
        Center c = load(id);
        c.setActive(active);
        return saved(c);
    }

    /** Refused while the schedule has times there; the photo goes along (the database cascades). */
    @Transactional
    public void delete(UUID id) {
        Center c = load(id);
        long used = times.countByCenterId(id);
        if (used > 0) {
            throw new BusinessRuleException("لا يمكن حذف «" + c.getName() + "» لأن له مواعيد في الجدول (" + used
                    + "). احذف مواعيده أو انقلها إلى سنتر آخر أولًا، أو أخفِ السنتر بدلًا من حذفه");
        }
        centers.delete(c);
    }

    @Transactional
    public List<CenterAdmin> reorder(List<UUID> ids, List<UUID> was) {
        List<Center> rows = centers.findAllForUpdate();
        if (was != null && !was.equals(rows.stream()
                .sorted(Comparator.comparingInt(Center::getSortOrder).thenComparing(Center::getCreatedAt))
                .map(Center::getId).toList())) {
            throw new BusinessRuleException("تغيّر ترتيب السناتر من مكان آخر. راجع الترتيب الحالي ثم حاول من جديد");
        }
        Map<UUID, Center> all = rows.stream().collect(Collectors.toMap(Center::getId, Function.identity()));
        if (ids.size() != all.size() || !all.keySet().equals(new HashSet<>(ids))) {
            throw new BusinessRuleException("قائمة الترتيب لا تطابق السناتر الحالية. حدّث الصفحة وحاول من جديد");
        }
        for (int i = 0; i < ids.size(); i++) all.get(ids.get(i)).setSortOrder(i + 1);
        centers.saveAll(all.values());
        return list();
    }

    @Transactional(readOnly = true)
    public byte[] photo(UUID id) {
        return photos.findById(id).map(CenterPhoto::getImage).orElseThrow(CenterService::noPhoto);
    }

    /** Stored as a clean 4:3 JPEG. */
    public CenterAdmin setPhoto(UUID id, MultipartFile file) {
        // Before the transaction: pictures wait their turn, and must not hold a database connection meanwhile.
        byte[] jpeg = sanitizer.toJpeg(file, PHOTO_WIDTH, PHOTO_HEIGHT);
        return tx.execute(t -> {
            Center c = load(id);
            CenterPhoto photo = photos.findById(id).orElseGet(CenterPhoto::new);
            photo.setCenterId(id);
            photo.setImage(jpeg);
            photos.save(photo);
            c.setPhotoUpdatedAt(Instant.now());
            return saved(c);
        });
    }

    @Transactional
    public CenterAdmin removePhoto(UUID id) {
        Center c = load(id);
        photos.findById(id).ifPresent(photos::delete);
        c.setPhotoUpdatedAt(null);
        return saved(c);
    }

    // ── schedule ────────────────────────────────────────────────────────────

    /** By start time; the dashboard orders and filters them further. */
    @Transactional(readOnly = true)
    public List<TimeAdmin> times() {
        Map<UUID, String> center = centers.findAll().stream().collect(Collectors.toMap(Center::getId, Center::getName));
        Map<UUID, String> grade = grades.findAll().stream().collect(Collectors.toMap(Grade::getId, Grade::getLabelAr));
        return times.findAllByOrderByStartMinuteAscCreatedAtAsc().stream()
                .map(t -> new TimeAdmin(t.getId(), t.getCenterId(), center.get(t.getCenterId()), t.getGradeId(),
                        grade.get(t.getGradeId()), t.dayList(), t.getStartMinute(), t.getEndMinute(), t.getNote()))
                .toList();
    }

    @Transactional
    public void addTime(TimeBody body) {
        if (times.count() >= MAX_TIMES) {
            throw BusinessRuleException.invalid("وصل الجدول إلى الحد الأقصى، وهو " + MAX_TIMES + " موعد");
        }
        write(new CenterTime(), checked(body));
    }

    @Transactional
    public void updateTime(UUID id, TimeBody body) {
        CenterTime t = loadTime(id);
        TimeFields now = TimeFields.of(t);
        TimeFields to = checked(body);
        if (body.seen() != null && !now.equals(to) && !now.equals(body.seen())) throw new BusinessRuleException(CHANGED);
        write(t, to);
    }

    @Transactional
    public void deleteTime(UUID id) {
        times.delete(loadTime(id));
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    private CenterAdmin write(Center c, CenterFields to) {
        c.setName(to.name());
        c.setAddress(to.address());
        c.setMapUrl(to.map_url());
        c.setActive(to.active());
        return saved(c);
    }

    private CenterAdmin saved(Center c) {
        return CenterAdmin.of(centers.save(c), times.countByCenterId(c.getId()));
    }

    private static CenterFields clean(CenterBody body) {
        String link = MapLink.in(body.map_url()).orElseThrow(() -> new FieldValidationException(
                HttpStatus.UNPROCESSABLE_ENTITY, "map_url", "هذا ليس رابط مكان على خرائط جوجل. افتح المكان على الخرائط، ثم اضغط «مشاركة» وانسخ الرابط"));
        return new CenterFields(oneLine(body.name()), oneLine(body.address()), link, body.active());
    }

    private void write(CenterTime t, TimeFields to) {
        t.setCenterId(to.center_id());
        t.setGradeId(to.grade_id());
        t.setDayList(to.days());
        t.setStartMinute((short) to.start());
        t.setEndMinute((short) to.end());
        t.setNote(to.note());
        times.save(t);
    }

    private TimeFields checked(TimeBody b) {
        if (b.end() <= b.start()) {
            throw new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, "end", "وقت النهاية يجب أن يكون بعد وقت البداية");
        }
        if (!centers.existsById(b.center_id())) {
            throw new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, "center_id", "هذا السنتر لم يعد موجودًا");
        }
        if (!grades.existsById(b.grade_id())) {
            throw new FieldValidationException(HttpStatus.UNPROCESSABLE_ENTITY, "grade_id", "هذا الصف لم يعد موجودًا");
        }
        return new TimeFields(b.center_id(), b.grade_id(), b.days().stream().distinct().sorted().toList(),
                b.start(), b.end(), oneLine(b.note()));
    }

    private Center load(UUID id) {
        return centers.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("هذا السنتر غير موجود"));
    }

    private CenterTime loadTime(UUID id) {
        return times.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("هذا الموعد غير موجود"));
    }

    private static ResourceNotFoundException noPhoto() {
        return new ResourceNotFoundException("لا توجد صورة لهذا السنتر");
    }

    private static String oneLine(String s) {
        if (s == null) return null;
        String t = s.strip().replaceAll("\\s+", " ");
        return t.isEmpty() ? null : t;
    }
}
