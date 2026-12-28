package com.online.catalog.material;

import com.online.catalog.lecture.LectureRepository;
import com.online.catalog.material.MaterialDtos.MaterialDto;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.StorageService;
import com.online.enrollment.EnrollmentRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Service
public class MaterialService {

    private static final Logger log = LoggerFactory.getLogger(MaterialService.class);

    static final int MAX_TITLE = 190;
    static final int MAX_DESCRIPTION = 2000;

    private final MaterialRepository materials;
    private final LectureRepository lectures;
    private final StorageService storage;
    private final EnrollmentRepository enrollments;

    public MaterialService(MaterialRepository materials, LectureRepository lectures, StorageService storage,
                           EnrollmentRepository enrollments) {
        this.materials = materials;
        this.lectures = lectures;
        this.storage = storage;
        this.enrollments = enrollments;
    }

    @Transactional(readOnly = true)
    public List<MaterialDto> listByLecture(UUID lectureId) {
        List<Material> rows = materials.findByLectureIdOrderBySortOrderAsc(lectureId);
        if (rows.isEmpty()) requireLecture(lectureId);
        return rows.stream().map(m -> MaterialDto.of(m, sizeOf(m))).toList();
    }

    @Transactional
    public MaterialDto upload(UUID lectureId, MultipartFile file, String title, String description, String actor) {
        requireLecture(lectureId);
        String original = file == null ? null : file.getOriginalFilename();
        String ext = FileTypes.extensionOf(original);
        if (!FileTypes.isAllowed(ext)) {
            throw BusinessRuleException.invalid("نوع الملف غير مسموح. المسموح: PDF و Word و Excel و PowerPoint "
                    + "والصور والصوت والفيديو والملفات المضغوطة");
        }
        String name = title != null && !title.isBlank() ? title.strip() : titleFrom(original, ext);
        if (name.length() > MAX_TITLE) {
            throw BusinessRuleException.invalid("عنوان الملف طويل جداً (" + MAX_TITLE + " حرفاً كحد أقصى)");
        }
        String about = description == null || description.isBlank() ? null : description.strip();
        if (about != null && about.length() > MAX_DESCRIPTION) {
            throw BusinessRuleException.invalid("الوصف طويل جداً (" + MAX_DESCRIPTION + " حرف كحد أقصى)");
        }
        StorageService.Stored stored = storage.store(file, "materials/" + lectureId);
        // The file is on disk before the row: if the row is not saved (or the
        // transaction rolls back later), the file goes too - never an orphan.
        onRollback(() -> deleteFile(stored.storageKey()));
        Material m = new Material();
        m.setLectureId(lectureId);
        m.setTitle(name);
        m.setDescription(about);
        m.setFileType(FileTypes.typeOf(ext));
        m.setStorageKey(stored.storageKey());
        m.setSortOrder(materials.maxSortOrder(lectureId) + 1);
        m.setCreatedBy(actor);
        m.setUpdatedBy(actor);
        try {
            materials.saveAndFlush(m);
        } catch (RuntimeException e) {
            if (!TransactionSynchronizationManager.isSynchronizationActive()) deleteFile(stored.storageKey());
            throw e;
        }
        return MaterialDto.of(m, stored.size());
    }

    /** No title typed: the file's own name (never a path), cut to what fits with its extension kept. */
    static String titleFrom(String filename, String ext) {
        String name = filename.substring(Math.max(filename.lastIndexOf('/'), filename.lastIndexOf('\\')) + 1).strip();
        if (name.length() <= MAX_TITLE) return name;
        return name.substring(0, MAX_TITLE - ext.length() - 1).strip() + "." + ext;
    }

    /** The name a download is saved under: the title, plus the stored file's
     *  extension when the title does not already end with it. */
    public static String downloadName(Material m) {
        String title = m.getTitle();
        String ext = FileTypes.extensionOf(m.getStorageKey());
        if (ext == null || ext.length() > 8) return title;
        return title.toLowerCase(java.util.Locale.ROOT).endsWith("." + ext) ? title : title + "." + ext;
    }

    /** What a file is served as: by the extension it was accepted with. */
    static String contentType(Material m) {
        return FileTypes.typeOf(FileTypes.extensionOf(m.getStorageKey()));
    }

    private static void onRollback(Runnable action) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) return;
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) action.run();
            }
        });
    }

    /** The row goes first; the file only once that commits, so a rolled-back
     *  delete never leaves a row pointing at a missing file. */
    @Transactional
    public void delete(UUID id) {
        Material m = load(id);
        materials.delete(m);
        deleteAfterCommit(List.of(m.getStorageKey()));
    }

    /**
     * Lectures are about to be deleted: the database takes their file rows along
     * (cascade), and the files themselves go once that commits. Call it with the
     * lectures locked, so no upload slips in between.
     */
    @Transactional
    public void deleteFilesOf(Collection<UUID> lectureIds) {
        if (!lectureIds.isEmpty()) deleteAfterCommit(materials.storageKeys(lectureIds));
    }

    private void deleteAfterCommit(List<String> keys) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            keys.forEach(this::deleteFile);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                keys.forEach(MaterialService.this::deleteFile);
            }
        });
    }

    /** Best effort: the row is already gone, a leftover file only costs space. */
    private void deleteFile(String key) {
        try {
            storage.delete(key);
        } catch (RuntimeException e) {
            log.warn("Could not delete stored file {}: {}", key, e.getMessage());
        }
    }

    /** Returns the stored file plus the material for headers. Staff with
     *  read:courses may download anything; anyone else (every account is at
     *  least a student) needs an active enrollment in the material's lecture. */
    @Transactional(readOnly = true)
    public Download download(UUID id, UUID userId, boolean staff) {
        Material m = load(id);
        if (!staff && !enrollments.existsByUserIdAndLectureIdAndStatus(userId, m.getLectureId(), "active")) {
            throw new BusinessRuleException(HttpStatus.FORBIDDEN, "فعّل المحاضرة أولاً لتتمكن من تنزيل ملفاتها");
        }
        return new Download(m, storage.load(m.getStorageKey()));
    }

    public record Download(Material material, Resource resource) {}

    /** File size from storage (a stat for local files); null when unavailable. */
    private Long sizeOf(Material m) {
        try {
            return storage.load(m.getStorageKey()).contentLength();
        } catch (Exception e) {
            return null;
        }
    }

    private void requireLecture(UUID lectureId) {
        if (!lectures.existsById(lectureId)) throw new ResourceNotFoundException("المحاضرة غير موجودة");
    }

    private Material load(UUID id) {
        return materials.findById(id).orElseThrow(() -> new ResourceNotFoundException("الملف غير موجود"));
    }
}
