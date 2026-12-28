package com.online.common.storage;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.PathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

/** Dev storage on the local filesystem, rooted at app.storage.local-dir. */
@Service
public class LocalStorageService implements StorageService {

    private static final Logger log = LoggerFactory.getLogger(LocalStorageService.class);

    /** How much of a file's own name is kept on disk: file systems stop at 255 characters, Windows at 260 for a whole path. */
    private static final int MAX_BASE = 60;
    private static final int MAX_EXTENSION = 10;

    private final Path root;
    private final long maxFileBytes;

    public LocalStorageService(StorageProperties props) {
        this.root = Path.of(props.localDir()).toAbsolutePath().normalize();
        this.maxFileBytes = props.maxFileBytes();
        try {
            Files.createDirectories(root);
        } catch (IOException e) {
            throw new IllegalStateException("Cannot create storage dir: " + root, e);
        }
    }

    /** All of the file or nothing: a copy that stops half way (disk full, upload cut off) leaves no part behind. */
    @Override
    public Stored store(MultipartFile file, String folder) {
        if (file == null || file.isEmpty()) {
            throw BusinessRuleException.invalid("الملف فارغ");
        }
        if (file.getSize() > maxFileBytes) {
            throw new BusinessRuleException(HttpStatus.PAYLOAD_TOO_LARGE,
                    "حجم الملف أكبر من المسموح (" + maxFileBytes / (1024 * 1024) + " ميجابايت كحد أقصى)");
        }
        String key = sanitize(folder) + "/" + UUID.randomUUID() + "_" + diskName(file.getOriginalFilename());
        Path target = resolve(key);
        try {
            Files.createDirectories(target.getParent());
            long copied;
            try (var in = file.getInputStream()) {
                copied = Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
            }
            if (copied != file.getSize()) {
                throw new IOException("stored " + copied + " of " + file.getSize() + " bytes");
            }
        } catch (IOException | RuntimeException e) {
            delete(key);
            log.error("Could not store an uploaded file of {} bytes", file.getSize(), e);
            throw new BusinessRuleException(HttpStatus.INSUFFICIENT_STORAGE, isFull(file.getSize())
                    ? "مساحة التخزين على الخادم ممتلئة، ولم يُحفظ الملف"
                    : "تعذّر حفظ الملف على الخادم. حاول مرة أخرى");
        }
        return new Stored(key, file.getSize());
    }

    private boolean isFull(long needed) {
        try {
            return Files.getFileStore(root).getUsableSpace() < needed;
        } catch (IOException e) {
            return false;
        }
    }

    @Override
    public Resource load(String storageKey) {
        Path path = resolve(storageKey);
        if (!Files.exists(path)) {
            throw new ResourceNotFoundException("الملف غير موجود");
        }
        return new PathResource(path);
    }

    @Override
    public void delete(String storageKey) {
        try {
            Files.deleteIfExists(resolve(storageKey));
        } catch (IOException e) {
            // Best effort: nothing points at it any more, it only takes up space.
            log.warn("Could not delete stored file {}: {}", storageKey, e.toString());
        }
    }

    /** Resolve inside root, refusing any path traversal outside it. */
    private Path resolve(String key) {
        Path p = root.resolve(key).normalize();
        if (!p.startsWith(root)) {
            throw new BusinessRuleException("مسار ملف غير صالح");
        }
        return p;
    }

    /** The upload's name in plain characters, cut short; its extension stays (a download is named and typed by it). */
    static String diskName(String original) {
        String s = sanitize(original);
        int dot = s.lastIndexOf('.');
        String base = dot > 0 ? s.substring(0, dot) : s;
        String ext = dot > 0 ? s.substring(dot) : "";
        if (ext.length() > MAX_EXTENSION) ext = "";
        return (base.length() > MAX_BASE ? base.substring(0, MAX_BASE) : base) + ext;
    }

    private static String sanitize(String s) {
        if (s == null || s.isBlank()) return "file";
        return s.replaceAll("[^a-zA-Z0-9._-]", "_");
    }
}
