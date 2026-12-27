package com.online.common.web;

import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every endpoint of the server says who may call it. One without a permission
 * is open to any signed-in account (or to everyone), so it has to be listed
 * here, by someone who made sure it only touches the caller's own data.
 */
class ApiSurfaceTest {

    /** No session needed: the same paths as SecurityConfig's permitAll. */
    private static final List<String> PUBLIC = List.of("/api/auth/", "/api/health", "/api/public/");

    /** Any signed-in account, on its own data only (each service checks whose it is). */
    private static final List<String> OWN_DATA = List.of("/api/profile", "/api/push/", "/api/redeem", "/api/stats",
            "/api/student/", "/api/catalog/", "/api/birthday-gift",
            "/api/lectures/{lectureId}/items/{itemId}/video/", "/api/lectures/{lectureId}/items/{itemId}/notes",
            "/api/lectures/{lectureId}/items/{itemId}/comments", "/api/notes/", "/api/comments/my-replies",
            // checked in the service: enrolment, or having answered / been answered by them
            "/api/materials/{id}/download", "/api/questions/{id}/image", "/api/comments/avatar/{userId}",
            // names of the grades, for pickers
            "/api/grades");

    @Test
    void everyEndpointNeedsAPermissionOrIsKnownToBeOpen() throws Exception {
        Map<String, String> endpoints = endpoints();
        assertThat(endpoints).hasSizeGreaterThan(100); // the scan really found the API
        assertThat(endpoints.entrySet().stream()
                .filter(e -> e.getValue() == null)
                .map(Map.Entry::getKey)
                .filter(e -> !open(e)))
                .as("endpoints any signed-in account may call without being listed").isEmpty();
    }

    /** A misspelt code never matches anybody, and one no migration grants locks even the super admin out. */
    @Test
    void everyPermissionAskedForExists() throws Exception {
        Set<String> known = new TreeSet<>();
        for (Resource sql : new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*.sql")) {
            Matcher m = Pattern.compile("'([a-z]+(?::[a-z]+)+)'").matcher(sql.getContentAsString(StandardCharsets.UTF_8));
            while (m.find()) known.add(m.group(1));
        }
        Set<String> asked = new TreeSet<>();
        for (String rule : endpoints().values()) {
            Matcher m = Pattern.compile("PERM_([a-z:]+)").matcher(rule == null ? "" : rule);
            while (m.find()) asked.add(m.group(1));
        }
        assertThat(asked).hasSizeGreaterThan(40);
        assertThat(known).containsAll(asked);
    }

    private static boolean open(String endpoint) {
        String path = endpoint.substring(endpoint.indexOf(' ') + 1);
        // Grades are read by everyone and changed by whoever holds the permission.
        if (path.startsWith("/api/grades")) return endpoint.equals("GET /api/grades");
        return PUBLIC.stream().anyMatch(path::startsWith) || OWN_DATA.stream().anyMatch(path::startsWith);
    }

    /** "GET /api/users/{id}" -> its @PreAuthorize (the method's, or the class's), null = none. */
    private static Map<String, String> endpoints() throws Exception {
        var scan = new ClassPathScanningCandidateComponentProvider(false);
        scan.addIncludeFilter(new AnnotationTypeFilter(RestController.class));
        Map<String, String> out = new TreeMap<>();
        for (var bean : scan.findCandidateComponents("com.online")) {
            Class<?> type = Class.forName(bean.getBeanClassName());
            if (type.isMemberClass()) continue; // a controller made up inside a test
            RequestMapping base = AnnotatedElementUtils.findMergedAnnotation(type, RequestMapping.class);
            String prefix = base == null || base.path().length == 0 ? "" : base.path()[0];
            PreAuthorize all = AnnotatedElementUtils.findMergedAnnotation(type, PreAuthorize.class);
            for (Method m : type.getDeclaredMethods()) {
                RequestMapping own = AnnotatedElementUtils.findMergedAnnotation(m, RequestMapping.class);
                if (own == null) continue;
                PreAuthorize rule = AnnotatedElementUtils.findMergedAnnotation(m, PreAuthorize.class);
                String path = prefix + (own.path().length == 0 ? "" : own.path()[0]);
                out.put(own.method()[0] + " " + path, rule != null ? rule.value() : all != null ? all.value() : null);
            }
        }
        return out;
    }
}
