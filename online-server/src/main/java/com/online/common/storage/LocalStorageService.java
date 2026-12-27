package com.online.common.storage;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import org.springframework.core.io.PathResource;
import org.springframework.core.io.Resource;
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

    @Override
    public Stored store(MultipartFile file, String folder) {
        if (file == null || file.isEmpty()) {
            throw BusinessRuleException.invalid("الملف فارغ");
        }
        if (file.getSize() > maxFileBytes) {
            throw new BusinessRuleException(org.springframework.http.HttpStatus.PAYLOAD_TOO_LARGE, "حجم الملف أكبر من المسموح");
        }
        String safeFolder = sanitize(folder);
        String original = sanitize(file.getOriginalFilename());
        String key = safeFolder + "/" + UUID.randomUUID() + "_" + original;
        Path target = resolve(key);
        try {
            Files.createDirectories(target.getParent());
            try (var in = file.getInputStream()) {
                Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            throw new IllegalStateException("Failed to store file", e);
        }
        return new Stored(key, file.getContentType(), file.getSize());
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
        } catch (IOException ignored) {
            // best-effort; a missing file is not an error on delete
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

    private String sanitize(String s) {
        if (s == null || s.isBlank()) return "file";
        return s.replaceAll("[^a-zA-Z0-9._-]", "_");
    }
}
