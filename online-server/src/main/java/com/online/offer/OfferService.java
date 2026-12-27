package com.online.offer;

import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.DuplicateResourceException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.offer.OfferDtos.OfferDetail;
import com.online.offer.OfferDtos.OfferRequest;
import com.online.offer.OfferDtos.OfferSummary;
import com.online.offer.entity.Offer;
import com.online.common.storage.ImageSanitizer;
import com.online.offer.entity.OfferImage;
import com.online.offer.entity.OfferLecture;
import com.online.offer.repository.OfferImageRepository;
import org.springframework.web.multipart.MultipartFile;
import com.online.offer.repository.OfferLectureRepository;
import com.online.offer.repository.OfferRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class OfferService {

    private final OfferRepository offers;
    private final OfferLectureRepository offerLectures;
    private final GradeRepository grades;
    private final OfferImageRepository images;
    private final ImageSanitizer sanitizer;

    @PersistenceContext
    private EntityManager em;

    public OfferService(OfferRepository offers, OfferLectureRepository offerLectures, GradeRepository grades,
                        OfferImageRepository images, ImageSanitizer sanitizer) {
        this.offers = offers;
        this.offerLectures = offerLectures;
        this.grades = grades;
        this.images = images;
        this.sanitizer = sanitizer;
    }

    /** Cover picture: stored as a sanitized 1200x900 JPEG. Returns the new version. */
    @Transactional
    public long setImage(UUID id, MultipartFile file) {
        Offer o = load(id);
        byte[] jpeg = sanitizer.toJpeg(file, 1200, 900);
        Instant now = Instant.now();
        OfferImage img = images.findById(id).orElseGet(() -> {
            OfferImage fresh = new OfferImage();
            fresh.setOfferId(id);
            return fresh;
        });
        img.setImage(jpeg);
        img.setContentType("image/jpeg");
        img.setUpdatedAt(now);
        images.save(img);
        o.setImageUpdatedAt(now);
        offers.save(o);
        return now.toEpochMilli();
    }

    @Transactional
    public void removeImage(UUID id) {
        Offer o = load(id);
        images.findById(id).ifPresent(images::delete);
        o.setImageUpdatedAt(null);
        offers.save(o);
    }

    @Transactional(readOnly = true)
    public OfferImage image(UUID id) {
        return images.findById(id).orElseThrow(() -> new ResourceNotFoundException("لا توجد صورة للعرض"));
    }

    private static Long version(Offer o) {
        return o.getImageUpdatedAt() == null ? null : o.getImageUpdatedAt().toEpochMilli();
    }

    @Transactional(readOnly = true)
    public Page<OfferSummary> search(String q, UUID gradeId, String status, Pageable pageable) {
        Page<Offer> page = offers.search(q, gradeId, status, pageable);
        Map<UUID, String> gradeLabels = gradeLabelMap();
        List<UUID> ids = page.getContent().stream().map(Offer::getId).toList();
        Map<UUID, Long> counts = lectureCounts(ids);
        Map<UUID, long[]> codes = codeCounts(ids);
        return page.map(o -> {
            long[] c = codes.getOrDefault(o.getId(), new long[2]);
            return new OfferSummary(o.getId(), o.getName(), o.getGradeId(),
                    gradeLabels.get(o.getGradeId()), o.getPrice(), o.getDiscount(), o.getSlug(), o.getStatus(),
                    counts.getOrDefault(o.getId(), 0L), c[0], c[1], version(o));
        });
    }

    /** offer id -> [all codes, unused codes]. */
    @SuppressWarnings("unchecked")
    private Map<UUID, long[]> codeCounts(List<UUID> ids) {
        Map<UUID, long[]> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        List<Object[]> rows = em.createNativeQuery("""
                select offer_id, count(*), count(*) filter (where status = 'unused')
                from voucher where offer_id in (:ids) group by offer_id""")
                .setParameter("ids", ids).getResultList();
        for (Object[] r : rows) {
            out.put((UUID) r[0], new long[]{((Number) r[1]).longValue(), ((Number) r[2]).longValue()});
        }
        return out;
    }

    @Transactional(readOnly = true)
    public OfferDetail get(UUID id) {
        Offer o = load(id);
        List<UUID> lectureIds = offerLectures.findByOfferId(id).stream().map(OfferLecture::getLectureId).toList();
        return toDetail(o, lectureIds);
    }

    @Transactional
    public OfferDetail create(OfferRequest req) {
        String slug = resolveSlug(req.slug(), null);
        requireBundle(req.grade_id(), req.lecture_ids(), List.of());
        Offer o = new Offer();
        apply(o, req, slug);
        offers.save(o);
        setBundle(o.getId(), req.lecture_ids());
        return get(o.getId());
    }

    @Transactional
    public OfferDetail update(UUID id, OfferRequest req) {
        // Locked, so two staff saving the same offer at once go one after the
        // other: the lectures end up as the last of them chose, never a mix of both.
        Offer o = em.find(Offer.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (o == null) throw notFound();
        String slug = resolveSlug(req.slug(), o);
        if (!o.getGradeId().equals(req.grade_id())) requireNoCodesLeft(id);
        requireBundle(req.grade_id(), req.lecture_ids(), currentLectures(id));
        apply(o, req, slug);
        offers.save(o);
        offerLectures.deleteByOfferId(id);
        setBundle(id, req.lecture_ids());
        return get(id);
    }

    @Transactional
    public void delete(UUID id) {
        Offer o = load(id);
        long codes = ((Number) em.createNativeQuery("""
                select (select count(*) from voucher where offer_id = :id)
                     + (select count(*) from voucher_batch where offer_id = :id)""")
                .setParameter("id", id).getSingleResult()).longValue();
        if (codes > 0) {
            throw new BusinessRuleException("لا يمكن حذف عرض مرتبط بأكواد. أوقفه بدلًا من حذفه");
        }
        offers.delete(o); // offer_lecture cascade via DB FK
    }

    private void apply(Offer o, OfferRequest req, String slug) {
        o.setName(req.name());
        o.setBrief(req.brief());
        o.setGradeId(req.grade_id());
        BigDecimal price = req.price() == null ? BigDecimal.ZERO : req.price();
        // The discount is an amount in EGP taken off the price; 0 means none.
        BigDecimal discount = req.discount() == null || req.discount().signum() == 0 ? null : req.discount();
        if (discount != null && discount.compareTo(price) > 0) {
            throw BusinessRuleException.invalid("الخصم أكبر من سعر العرض");
        }
        o.setPrice(price);
        o.setDiscount(discount);
        o.setSlug(slug);
        o.setStatus(req.status() == null ? "active" : req.status());
        o.markPublishedIfActive();
    }

    /**
     * The ids alone, not the entities: setBundle's save() of a row loaded here
     * would find it still managed and insert nothing after the delete.
     */
    @SuppressWarnings("unchecked")
    private List<UUID> currentLectures(UUID id) {
        return em.createNativeQuery("select lecture_id from offer_lecture where offer_id = :id")
                .setParameter("id", id).getResultList();
    }

    /** An offer's codes work only for its grade: moving it would leave the codes already handed out useless. */
    private void requireNoCodesLeft(UUID id) {
        long unused = ((Number) em.createNativeQuery("select count(*) from voucher where offer_id = :id and status = 'unused'")
                .setParameter("id", id).getSingleResult()).longValue();
        if (unused > 0) {
            throw new BusinessRuleException("لا يمكن تغيير صف العرض لأن له أكوادًا لم تُستخدم بعد (" + unused
                    + "). أوقف هذه الأكواد أولًا، أو أنشئ عرضًا جديدًا للصف الآخر");
        }
    }

    /**
     * Every bundled lecture must exist and belong to a course of the offer's
     * grade. Center lectures are free for everyone, so none may be added to
     * something sold (one that is in the offer already may stay).
     */
    private void requireBundle(UUID gradeId, List<UUID> lectureIds, List<UUID> current) {
        if (gradeId == null || lectureIds == null || lectureIds.isEmpty()) return;
        List<UUID> ids = lectureIds.stream().filter(java.util.Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) return;
        @SuppressWarnings("unchecked")
        List<Object[]> found = em.createNativeQuery("""
                select l.id, c.type from lecture l join course c on c.id = l.course_id
                where l.id in (:ids) and c.grade_id = :g""")
                .setParameter("ids", ids).setParameter("g", gradeId).getResultList();
        if (found.size() != ids.size()) {
            throw BusinessRuleException.invalid("يجب أن تكون كل محاضرات العرض من صف العرض نفسه");
        }
        if (found.stream().anyMatch(r -> "center".equals(r[1]) && !current.contains((UUID) r[0]))) {
            throw BusinessRuleException.invalid("محاضرات السنتر مجانية، ولا يمكن إضافتها إلى عرض");
        }
    }

    private void setBundle(UUID offerId, List<UUID> lectureIds) {
        if (lectureIds == null) return;
        lectureIds.stream().filter(java.util.Objects::nonNull).distinct().forEach(lid -> offerLectures.save(new OfferLecture(offerId, lid)));
    }

    private String resolveSlug(String requested, Offer existing) {
        String slug = requested != null && !requested.isBlank()
                ? requested.trim().toLowerCase().replaceAll("[^a-z0-9-]+", "-").replaceAll("(^-|-$)", "")
                : "offer-" + UUID.randomUUID().toString().substring(0, 8);
        if (slug.isBlank()) slug = "offer-" + UUID.randomUUID().toString().substring(0, 8);
        boolean unchanged = existing != null && existing.getSlug().equalsIgnoreCase(slug);
        if (!unchanged && offers.existsBySlugIgnoreCase(slug)) {
            throw new DuplicateResourceException("هذا الرابط (slug) مستخدم من قبل");
        }
        return slug;
    }

    private Offer load(UUID id) {
        return offers.findById(id).orElseThrow(OfferService::notFound);
    }

    private static ResourceNotFoundException notFound() {
        return new ResourceNotFoundException("العرض غير موجود");
    }

    private Map<UUID, Long> lectureCounts(List<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        Map<UUID, Long> map = new HashMap<>();
        for (Object[] row : offerLectures.countByOfferIds(ids)) {
            map.put((UUID) row[0], (Long) row[1]);
        }
        return map;
    }

    private Map<UUID, String> gradeLabelMap() {
        return grades.findAll().stream().collect(Collectors.toMap(Grade::getId, Grade::getLabelAr));
    }

    private OfferDetail toDetail(Offer o, List<UUID> lectureIds) {
        return new OfferDetail(o.getId(), o.getName(), o.getBrief(), o.getGradeId(),
                gradeLabelMap().get(o.getGradeId()), o.getPrice(), o.getDiscount(), o.getSlug(), o.getStatus(),
                lectureIds, version(o));
    }
}
