package com.online.common.storage;

import com.online.common.exception.BusinessRuleException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LocalStorageServiceTest {

    @TempDir
    Path dir;
    private LocalStorageService storage;

    @BeforeEach
    void setUp() {
        storage = new LocalStorageService(new StorageProperties(dir.toString(), 100));
    }

    @Test
    void aVeryLongArabicNameIsStoredUnderAShortOneWithItsExtension() throws Exception {
        var stored = storage.store(file("مذكرة ".repeat(40) + ".PDF", "abc"), "materials/x");
        String name = stored.storageKey().substring(stored.storageKey().lastIndexOf('/') + 1);
        assertThat(name).hasSizeLessThan(120).endsWith(".PDF").matches("[A-Za-z0-9._-]+");
        assertThat(storage.load(stored.storageKey()).contentLength()).isEqualTo(3);
        assertThat(stored.size()).isEqualTo(3);
    }

    @Test
    void namesThatAreNoNamesStayInsideTheFolder() throws Exception {
        for (String name : List.of("../../../evil.txt", "C:\\Windows\\win.ini", "..", ".", "a\u0000b.txt", "x." + "y".repeat(300))) {
            storage.store(file(name, "abc"), "materials/x");
        }
        assertThat(filesIn(dir)).hasSize(6).allMatch(p -> p.getParent().getFileName().toString().equals("materials_x"));
        assertThatThrownBy(() -> storage.load("../outside.txt")).isInstanceOf(BusinessRuleException.class);
    }

    /** The disk is full, or the upload breaks off: an error the person can read, and no part of the file. */
    @Test
    void aCopyThatStopsHalfWayLeavesNothing() throws Exception {
        MockMultipartFile breaking = new MockMultipartFile("file", "a.pdf", "application/pdf", new byte[50]) {
            @Override
            public InputStream getInputStream() {
                return new InputStream() {
                    private int sent;

                    @Override
                    public int read() throws IOException {
                        if (sent++ > 20) throw new IOException("No space left on device");
                        return 1;
                    }
                };
            }
        };
        assertThatThrownBy(() -> storage.store(breaking, "materials/x"))
                .isInstanceOfSatisfying(BusinessRuleException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.INSUFFICIENT_STORAGE))
                .hasMessageContaining("تعذّر حفظ الملف");
        assertThat(filesIn(dir)).isEmpty();
    }

    @Test
    void emptyAndTooLargeFilesAreRefused() throws Exception {
        assertThatThrownBy(() -> storage.store(file("a.pdf", ""), "m")).hasMessageContaining("فارغ");
        assertThatThrownBy(() -> storage.store(file("a.pdf", "x".repeat(101)), "m"))
                .isInstanceOfSatisfying(BusinessRuleException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE));
        assertThat(filesIn(dir)).isEmpty();
    }

    private static MockMultipartFile file(String name, String content) {
        return new MockMultipartFile("file", name, "application/pdf", content.getBytes());
    }

    private static List<Path> filesIn(Path dir) throws IOException {
        try (Stream<Path> all = Files.walk(dir)) {
            return all.filter(Files::isRegularFile).toList();
        }
    }
}
