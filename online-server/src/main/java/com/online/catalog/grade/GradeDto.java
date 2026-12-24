package com.online.catalog.grade;

import java.util.UUID;

public record GradeDto(UUID id, String label_ar, String stage, int sort_order, boolean active) {
    public static GradeDto of(Grade g) {
        return new GradeDto(g.getId(), g.getLabelAr(), g.getStage(), g.getSortOrder(), g.isActive());
    }
}
