package com.online.common.web;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.util.Map;

/**
 * Split probes so a slow database does not cause restart loops:
 *   /api/health       - liveness: the process is up. Never touches the DB.
 *   /api/health/ready - readiness: the DB answers. Returns 503 if it does not.
 */
@RestController
@RequestMapping("/api/health")
public class HealthController {

    private final DataSource dataSource;

    public HealthController(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @GetMapping
    public Map<String, String> liveness() {
        return Map.of("status", "UP");
    }

    @GetMapping("/ready")
    public ResponseEntity<Map<String, String>> readiness() {
        try (Connection c = dataSource.getConnection()) {
            boolean ok = c.isValid(2);
            if (ok) {
                return ResponseEntity.ok(Map.of("status", "UP", "db", "UP"));
            }
        } catch (Exception ignored) {
            // fall through to 503
        }
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("status", "DOWN", "db", "DOWN"));
    }
}
