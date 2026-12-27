package com.online.common.storage;

import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;

/**
 * Storage abstraction so material files have one call site. Dev uses the local
 * filesystem ({@link LocalStorageService}); a Supabase Storage implementation
 * drops in later with no call-site change (same pattern as VideoProvider).
 */
public interface StorageService {

    record Stored(String storageKey, String contentType, long size) {}

    Stored store(MultipartFile file, String folder);

    Resource load(String storageKey);

    void delete(String storageKey);
}
