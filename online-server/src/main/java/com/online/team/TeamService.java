package com.online.team;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import com.online.team.TeamDtos.MemberAdmin;
import com.online.team.TeamDtos.MemberBody;
import com.online.team.TeamDtos.PublicMember;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** The teacher's team: managed by staff, introduced on the landing page. */
@Service
public class TeamService {

    /** Portrait, the shape of the landing page's arch (4:5). */
    static final int PHOTO_WIDTH = 720;
    static final int PHOTO_HEIGHT = 900;

    /** Every visitor's page loads the whole team, so it has an end. */
    static final int MAX_PEOPLE = 40;

    private final TeamMemberRepository members;
    private final TeamPhotoRepository photos;
    private final ImageSanitizer sanitizer;
    private final TransactionTemplate tx;

    public TeamService(TeamMemberRepository members, TeamPhotoRepository photos, ImageSanitizer sanitizer,
                       PlatformTransactionManager txManager) {
        this.members = members;
        this.photos = photos;
        this.sanitizer = sanitizer;
        this.tx = new TransactionTemplate(txManager);
    }

    /** Visible people who have a photo, in the order staff chose. */
    @Transactional(readOnly = true)
    public List<PublicMember> publicList() {
        return members.findByActiveTrueAndPhotoUpdatedAtIsNotNullOrderBySortOrderAscCreatedAtAsc().stream()
                .map(PublicMember::of).toList();
    }

    @Transactional(readOnly = true)
    public List<MemberAdmin> list() {
        return members.findAllByOrderBySortOrderAscCreatedAtAsc().stream().map(MemberAdmin::of).toList();
    }

    /** New people join at the end. */
    @Transactional
    public MemberAdmin create(MemberBody body) {
        List<TeamMember> all = members.findAll();
        if (all.size() >= MAX_PEOPLE) {
            throw new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "وصل الفريق إلى الحد الأقصى، وهو " + MAX_PEOPLE + " شخصًا");
        }
        TeamMember m = new TeamMember();
        m.setSortOrder(all.stream().mapToInt(TeamMember::getSortOrder).max().orElse(0) + 1);
        return save(m, body);
    }

    @Transactional
    public MemberAdmin update(UUID id, MemberBody body) {
        TeamMember m = load(id);
        // Saved already (the answer was lost and the form is sent again): nothing of anyone's is undone.
        boolean same = same(m, oneLine(body.name()), oneLine(body.job()), paragraph(body.bio()), body.active());
        TeamDtos.Seen seen = body.seen();
        if (seen != null && !same && !same(m, seen.name(), seen.job(), seen.bio(), seen.active())) {
            throw new BusinessRuleException(HttpStatus.CONFLICT,
                    "عدّل شخص آخر هذه البيانات بعد أن فتحتها. احفظ مرة أخرى لاعتماد ما كتبته، أو أغلق النافذة لترى تعديله");
        }
        return save(m, body);
    }

    /** The switch alone, so it never brings back words a colleague has changed since. */
    @Transactional
    public MemberAdmin setActive(UUID id, boolean active) {
        TeamMember m = load(id);
        m.setActive(active);
        return MemberAdmin.of(members.save(m));
    }

    /** Their photo goes with them (the database cascades). */
    @Transactional
    public void delete(UUID id) {
        members.delete(load(id));
    }

    @Transactional
    public List<MemberAdmin> reorder(List<UUID> ids, List<UUID> was) {
        List<TeamMember> people = members.findAllForUpdate();
        if (was != null && !was.equals(people.stream()
                .sorted(Comparator.comparingInt(TeamMember::getSortOrder).thenComparing(TeamMember::getCreatedAt))
                .map(TeamMember::getId).toList())) {
            throw new BusinessRuleException(HttpStatus.CONFLICT,
                    "تغيّر ترتيب الفريق من مكان آخر. راجع الترتيب الحالي ثم حاول من جديد");
        }
        Map<UUID, TeamMember> all = people.stream()
                .collect(Collectors.toMap(TeamMember::getId, Function.identity()));
        if (ids.size() != all.size() || !all.keySet().equals(new HashSet<>(ids))) {
            throw new BusinessRuleException(HttpStatus.CONFLICT,
                    "قائمة الترتيب لا تطابق الفريق الحالي. حدّث الصفحة وحاول من جديد");
        }
        for (int i = 0; i < ids.size(); i++) all.get(ids.get(i)).setSortOrder(i + 1);
        members.saveAll(all.values());
        return list();
    }

    /** Stored as a clean portrait JPEG. Returns the new version. */
    public long setPhoto(UUID id, MultipartFile file) {
        // Before the transaction: pictures wait their turn, and must not hold a database connection meanwhile.
        byte[] jpeg = sanitizer.toJpeg(file, PHOTO_WIDTH, PHOTO_HEIGHT);
        return tx.execute(s -> store(id, jpeg));
    }

    private long store(UUID id, byte[] jpeg) {
        TeamMember m = load(id);
        TeamPhoto photo = photos.findById(id).orElseGet(TeamPhoto::new);
        photo.setMemberId(id);
        photo.setImage(jpeg);
        photo.setContentType("image/jpeg");
        photos.save(photo);
        Instant now = Instant.now();
        m.setPhotoUpdatedAt(now);
        members.save(m);
        return now.toEpochMilli();
    }

    @Transactional(readOnly = true)
    public TeamPhoto photo(UUID id) {
        return photos.findById(id).orElseThrow(TeamService::noPhoto);
    }

    /** Hiding someone hides their photo as well, also from whoever kept its address. */
    @Transactional(readOnly = true)
    public TeamPhoto publicPhoto(UUID id) {
        if (!members.findById(id).map(TeamMember::isActive).orElse(false)) throw noPhoto();
        return photo(id);
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    private MemberAdmin save(TeamMember m, MemberBody body) {
        m.setName(oneLine(body.name()));
        m.setJob(oneLine(body.job()));
        m.setBio(paragraph(body.bio()));
        m.setActive(Boolean.TRUE.equals(body.active()));
        return MemberAdmin.of(members.save(m));
    }

    private static boolean same(TeamMember m, String name, String job, String bio, boolean active) {
        return Objects.equals(m.getName(), name) && Objects.equals(m.getJob(), job)
                && Objects.equals(m.getBio(), bio) && m.isActive() == active;
    }

    private static ResourceNotFoundException noPhoto() {
        return new ResourceNotFoundException("لا توجد صورة لهذا الشخص");
    }

    private TeamMember load(UUID id) {
        return members.findByIdForUpdate(id).orElseThrow(() -> new ResourceNotFoundException("هذا الشخص غير موجود في الفريق"));
    }

    private static String oneLine(String s) {
        if (s == null) return null;
        String t = s.trim().replaceAll("\\s+", " ");
        return t.isEmpty() ? null : t;
    }

    /** Line breaks are kept, one at a time; spaces around them are not. */
    static String paragraph(String s) {
        return s.trim().replaceAll("[ \\t\\x0B\\f\\r]+", " ").replaceAll(" ?\\n[ \\n]*", "\n");
    }
}
