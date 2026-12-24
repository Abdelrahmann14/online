package com.online.catalog.material;

import java.time.Instant;
import java.util.UUID;

public final class MaterialDtos {
    private MaterialDtos() {}

    /** size_bytes: stored file size, or null when unknown (file missing). */
    public record MaterialDto(UUID id, UUID lecture_id, String title, String file_type,
                              String description, int sort_order, Instant created_at, Long size_bytes) {
        static MaterialDto of(Material m, Long sizeBytes) {
            return new MaterialDto(m.getId(), m.getLectureId(), m.getTitle(), m.getFileType(),
                    m.getDescription(), m.getSortOrder(), m.getCreatedAt(), sizeBytes);
        }
    }
}
