package com.online.user;

import java.time.Instant;
import java.util.UUID;

/** Members list filters; every field is optional (null = no filter). */
public record UserFilter(String q, String status, String source, UUID gradeId, String gender, String role,
                         Instant from, Instant to) {}
