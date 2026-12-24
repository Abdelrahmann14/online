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

import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
public class MaterialService {

    private static final Logger log = LoggerFactory.getLogger(MaterialService.class);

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
        return materials.findByLectureIdOrderBySortOrderAsc(lectureId).stream()
                .map(m -> MaterialDto.of(m, sizeOf(m))).toList();
    }

    /** File kinds a lecture may carry: documents, sheets, slides, images, audio/video, archives. */
    static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "rtf", "odt", "ods", "odp",
            "jpg", "jpeg", "png", "gif", "webp",
            "mp3", "m4a", "wav", "ogg", "mp4", "webm",
            "zip", "rar", "7z");
    static final int MAX_TITLE = 190;
    static final int MAX_DESCRIPTION = 2000;

    @Transactional
    public MaterialDto upload(UUID lectureId, MultipartFile file, String title, String description, String actor) {
        if (!lectures.existsById(lectureId)) {
            throw new ResourceNotFoundException("المحاضرة غير موجودة");
        }
        String original = file == null ? null : file.getOriginalFilename();
        String ext = extensionOf(original);
        if (ext == null || !ALLOWED_EXTENSIONS.contains(ext)) {
            throw BusinessRuleException.invalid("نوع الملف غير مسموح. المسموح: PDF و Word و Excel و PowerPoint "
                    + "والصور والصوت والفيديو والملفات المضغوطة");
        }
        String name = title != null && !title.isBlank() ? title.strip() : original;
        if (name == null || name.isBlank()) {
            throw BusinessRuleException.invalid("اسم الملف مطلوب");
        }
        if (name.length() > MAX_TITLE) {
            throw BusinessRuleException.invalid("اسم الملف طويل جداً (" + MAX_TITLE + " حرفاً كحد أقصى)");
        }
        if (description != null && description.length() > MAX_DESCRIPTION) {
            throw BusinessRuleException.invalid("الوصف طويل جداً (" + MAX_DESCRIPTION + " حرف كحد أقصى)");
        }
        StorageService.Stored stored = storage.store(file, "materials/" + lectureId);
        // The file is on disk before the row: if the row is not saved (or the
        // transaction rolls back later), the file goes too - never an orphan.
        onRollback(() -> deleteFile(stored.storageKey()));
        Material m = new Material();
        m.setLectureId(lectureId);
        m.setTitle(name);
        m.setDescription(description);
        String type = stored.contentType();
        m.setFileType(type != null && type.length() > 255 ? "application/octet-stream" : type);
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

    /** Lower-case extension without the dot, or null. */
    static String extensionOf(String filename) {
        if (filename == null) return null;
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) return null;
        return filename.substring(dot + 1).toLowerCase(java.util.Locale.ROOT);
    }

    /** The name a download is saved under: the title, plus the stored file's
     *  extension when the title does not already end with it. */
    public static String downloadName(Material m) {
        String title = m.getTitle();
        String ext = extensionOf(m.getStorageKey());
        if (ext == null || ext.length() > 8) return title;
        return title.toLowerCase(java.util.Locale.ROOT).endsWith("." + ext) ? title : title + "." + ext;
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
        String key = m.getStorageKey();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    deleteFile(key);
                }
            });
        } else {
            deleteFile(key);
        }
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

    private Material load(UUID id) {
        return materials.findById(id).orElseThrow(() -> new ResourceNotFoundException("الملف غير موجود"));
    }
}
