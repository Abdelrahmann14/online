package com.online.topstudent;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import com.online.topstudent.TopStudentDtos.PublicStudent;
import com.online.topstudent.TopStudentDtos.SectionAdmin;
import com.online.topstudent.TopStudentDtos.StudentAdmin;
import com.online.topstudent.TopStudentDtos.StudentChange;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** The teacher's top students: photos and names, managed by staff, shown on the landing page. */
@Service
public class TopStudentService {

    /** Square, like the tiles of the landing page. */
    static final int PHOTO_SIDE = 512;
    static final int MAX_NAME = 80;

    /** Every visitor's page loads all of them, so they have an end. */
    static final int MAX_STUDENTS = 60;

    private final TopStudentRepository students;
    private final TopStudentPhotoRepository photos;
    private final TopStudentsSection section;
    private final ImageSanitizer sanitizer;
    private final TransactionTemplate tx;

    public TopStudentService(TopStudentRepository students, TopStudentPhotoRepository photos, TopStudentsSection section,
                             ImageSanitizer sanitizer, PlatformTransactionManager txManager) {
        this.students = students;
        this.photos = photos;
        this.section = section;
        this.sanitizer = sanitizer;
        this.tx = new TransactionTemplate(txManager);
    }

    /** Nobody while the part is hidden. */
    @Transactional(readOnly = true)
    public List<PublicStudent> publicList() {
        if (!section.visible()) return List.of();
        return students.findByActiveTrueOrderByCreatedAtAscIdAsc().stream().map(PublicStudent::of).toList();
    }

    /** Hiding a student, or the whole part, hides the photo as well, also from whoever kept its address. */
    @Transactional(readOnly = true)
    public byte[] publicPhoto(UUID id) {
        if (!section.visible() || !students.findById(id).map(TopStudent::isActive).orElse(false)) throw notFound();
        return photo(id);
    }

    @Transactional(readOnly = true)
    public SectionAdmin all() {
        return new SectionAdmin(section.visible(),
                students.findAllByOrderByCreatedAtAscIdAsc().stream().map(StudentAdmin::of).toList());
    }

    @Transactional(readOnly = true)
    public byte[] photo(UUID id) {
        return photos.findById(id).map(TopStudentPhoto::getImage).orElseThrow(TopStudentService::notFound);
    }

    @Transactional
    public void show(boolean visible) {
        section.show(visible);
    }

    /** Name and photo together, so nobody is ever left without a picture. */
    public StudentAdmin create(String name, MultipartFile file) {
        String clean = clean(name);
        // Before the transaction: pictures wait their turn, and must not hold a database connection meanwhile.
        byte[] jpeg = sanitizer.toJpeg(file, PHOTO_SIDE, PHOTO_SIDE);
        return tx.execute(t -> {
            if (students.count() >= MAX_STUDENTS) {
                throw BusinessRuleException.invalid("وصل الأوائل إلى الحد الأقصى، وهو " + MAX_STUDENTS + " طالبًا");
            }
            TopStudent s = new TopStudent();
            s.setName(clean);
            s = students.save(s);
            store(s.getId(), jpeg);
            return StudentAdmin.of(s);
        });
    }

    @Transactional
    public StudentAdmin update(UUID id, StudentChange change) {
        TopStudent s = load(id);
        if (change.name() != null) s.setName(clean(change.name()));
        if (change.active() != null) s.setActive(change.active());
        return StudentAdmin.of(students.save(s));
    }

    public StudentAdmin setPhoto(UUID id, MultipartFile file) {
        byte[] jpeg = sanitizer.toJpeg(file, PHOTO_SIDE, PHOTO_SIDE);
        return tx.execute(t -> {
            TopStudent s = load(id);
            store(id, jpeg);
            s.setPhotoUpdatedAt(Instant.now());
            return StudentAdmin.of(students.save(s));
        });
    }

    /** The photo goes along (the database cascades). */
    @Transactional
    public void delete(UUID id) {
        students.delete(load(id));
    }

    private void store(UUID id, byte[] jpeg) {
        TopStudentPhoto photo = photos.findById(id).orElseGet(TopStudentPhoto::new);
        photo.setStudentId(id);
        photo.setImage(jpeg);
        photos.save(photo);
    }

    private TopStudent load(UUID id) {
        return students.findById(id).orElseThrow(TopStudentService::notFound);
    }

    private static ResourceNotFoundException notFound() {
        return new ResourceNotFoundException("هذا الطالب غير موجود بين الأوائل");
    }

    private static String clean(String name) {
        String s = name == null ? "" : name.strip().replaceAll("\\s+", " ");
        if (s.isEmpty()) throw BusinessRuleException.invalid("اسم الطالب مطلوب");
        if (s.length() > MAX_NAME) throw BusinessRuleException.invalid("الاسم طويل جدًا (" + MAX_NAME + " حرفًا كحد أقصى)");
        return s;
    }
}
