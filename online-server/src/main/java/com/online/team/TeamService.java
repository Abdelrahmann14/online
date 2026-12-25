package com.online.team;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import com.online.team.TeamDtos.MemberAdmin;
import com.online.team.TeamDtos.MemberBody;
import com.online.team.TeamDtos.PublicMember;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** The teacher's team: managed by staff, introduced on the landing page. */
@Service
public class TeamService {

    /** Portrait, the shape of the landing page's arch (4:5). */
    static final int PHOTO_WIDTH = 720;
    static final int PHOTO_HEIGHT = 900;

    private final TeamMemberRepository members;
    private final TeamPhotoRepository photos;
    private final ImageSanitizer sanitizer;

    public TeamService(TeamMemberRepository members, TeamPhotoRepository photos, ImageSanitizer sanitizer) {
        this.members = members;
        this.photos = photos;
        this.sanitizer = sanitizer;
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
        TeamMember m = new TeamMember();
        m.setSortOrder(members.findAll().stream().mapToInt(TeamMember::getSortOrder).max().orElse(0) + 1);
        return save(m, body);
    }

    @Transactional
    public MemberAdmin update(UUID id, MemberBody body) {
        return save(load(id), body);
    }

    @Transactional
    public void delete(UUID id) {
        TeamMember m = load(id);
        photos.findById(id).ifPresent(photos::delete);
        members.delete(m);
    }

    @Transactional
    public List<MemberAdmin> reorder(List<UUID> ids) {
        Map<UUID, TeamMember> all = members.findAll().stream()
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
    @Transactional
    public long setPhoto(UUID id, MultipartFile file) {
        TeamMember m = load(id);
        byte[] jpeg = sanitizer.toJpeg(file, PHOTO_WIDTH, PHOTO_HEIGHT);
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
        return photos.findById(id).orElseThrow(() -> new ResourceNotFoundException("لا توجد صورة لهذا الشخص"));
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    private MemberAdmin save(TeamMember m, MemberBody body) {
        m.setName(oneLine(body.name()));
        m.setJob(oneLine(body.job()));
        m.setBio(paragraph(body.bio()));
        m.setActive(Boolean.TRUE.equals(body.active()));
        return MemberAdmin.of(members.save(m));
    }

    private TeamMember load(UUID id) {
        return members.findById(id).orElseThrow(() -> new ResourceNotFoundException("هذا الشخص غير موجود في الفريق"));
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
