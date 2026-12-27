package com.online.common.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.storage")
public record StorageProperties(String localDir, long maxFileBytes) {
    public StorageProperties {
        if (localDir == null || localDir.isBlank()) localDir = "./storage";
        if (maxFileBytes <= 0) maxFileBytes = 20L * 1024 * 1024; // 20 MB
    }
}
