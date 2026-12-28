package com.online.catalog.material;

import com.online.catalog.lecture.LectureRepository;
import com.online.catalog.material.MaterialDtos.MaterialDto;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.StorageService;
import com.online.enrollment.EnrollmentRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** What a lecture's file is called, served as, and what happens to it on disk. */
class MaterialServiceTest {

    private final MaterialRepository materials = mock(MaterialRepository.class);
    private final LectureRepository lectures = mock(LectureRepository.class);
    private final StorageService storage = mock(StorageService.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final MaterialService service = new MaterialService(materials, lectures, storage, enrollments);
    private final UUID lecture = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        when(lectures.existsById(lecture)).thenReturn(true);
        when(storage.store(any(), anyString())).thenReturn(new StorageService.Stored("m/1_a.pdf", 3));
    }

    @AfterEach
    void noTransactionLeft() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) TransactionSynchronizationManager.clearSynchronization();
    }

    @Test
    void theTypeFollowsTheExtensionNotWhatTheBrowserSaid() {
        assertThat(upload("مذكرة.PDF", "application/octet-stream", null).file_type()).isEqualTo("application/pdf");
        assertThat(upload("a.txt", "text/html", null).file_type()).isEqualTo("text/plain");
        assertThat(upload("a.png", "image/*", null).file_type()).isEqualTo("image/png");
        for (String name : List.of("a.html", "a.svg", "a.exe", "a.pdf.js", "pdf", "a.", "")) {
            assertThatThrownBy(() -> upload(name, "application/pdf", null)).as(name)
                    .isInstanceOf(BusinessRuleException.class).hasMessageContaining("نوع الملف");
        }
    }

    /** A download reads the extension too, so a row from before V45 is served right as well. */
    @Test
    void aDownloadIsTypedAndNamedByTheStoredExtension() {
        Material m = new Material();
        m.setTitle("مذكرة 1");
        m.setFileType("text/html");
        m.setStorageKey("materials_x/1_a.PDF");
        assertThat(MaterialService.contentType(m)).isEqualTo("application/pdf");
        assertThat(MaterialService.downloadName(m)).isEqualTo("مذكرة 1.pdf");
        m.setStorageKey("materials_x/1_a.xyz");
        assertThat(MaterialService.contentType(m)).isEqualTo("application/octet-stream");
    }

    @Test
    void withoutATitleTheFilesNameIsUsedCutToWhatFits() {
        assertThat(upload("C:\\Users\\teacher\\درس 1.pdf", null, " ").title()).isEqualTo("درس 1.pdf");
        String cut = upload("م".repeat(240) + ".pdf", null, null).title();
        assertThat(cut).hasSize(MaterialService.MAX_TITLE).endsWith("م.pdf");
        assertThat(upload("a.pdf", null, "  المذكرة  ").title()).isEqualTo("المذكرة");
        assertThatThrownBy(() -> upload("a.pdf", null, "م".repeat(191))).hasMessageContaining("عنوان الملف طويل");
    }

    @Test
    void theFileGoesWhenItsRowIsNotSaved() {
        TransactionSynchronizationManager.initSynchronization();
        when(materials.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("lecture is gone"));
        assertThatThrownBy(() -> upload("a.pdf", null, null)).isInstanceOf(DataIntegrityViolationException.class);
        verify(storage, never()).delete(anyString());
        TransactionSynchronizationManager.getSynchronizations()
                .forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));
        verify(storage).delete("m/1_a.pdf");
    }

    @Test
    void theFilesOfADeletedLectureGoOnlyOnceTheDeleteIsCommitted() {
        TransactionSynchronizationManager.initSynchronization();
        when(materials.storageKeys(List.of(lecture))).thenReturn(List.of("m/1.pdf", "m/2.pdf"));
        service.deleteFilesOf(List.of(lecture));
        verify(storage, never()).delete(anyString());
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        verify(storage).delete("m/1.pdf");
        verify(storage).delete("m/2.pdf");
    }

    @Test
    void onlyStaffAndStudentsOfTheLectureDownload() {
        Material m = new Material();
        m.setLectureId(lecture);
        m.setStorageKey("m/1.pdf");
        when(materials.findById(m.getId())).thenReturn(Optional.of(m));
        UUID student = UUID.randomUUID();
        assertThatThrownBy(() -> service.download(m.getId(), student, false)).hasMessageContaining("فعّل المحاضرة");
        verify(storage, never()).load(anyString());
        when(enrollments.existsByUserIdAndLectureIdAndStatus(student, lecture, "active")).thenReturn(true);
        assertThat(service.download(m.getId(), student, false).material()).isSameAs(m);
        assertThat(service.download(m.getId(), UUID.randomUUID(), true).material()).isSameAs(m);
    }

    @Test
    void theFilesOfALectureThatIsNotThereAreNotAnEmptyList() {
        assertThatThrownBy(() -> service.listByLecture(UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
        assertThat(service.listByLecture(lecture)).isEmpty();
    }

    /** V45 types the files already there by the same list. */
    @Test
    void theMigrationKnowsTheSameTypes() throws Exception {
        String sql = new ClassPathResource("db/migration/V45__material_type_by_extension.sql").getContentAsString(StandardCharsets.UTF_8);
        Map<String, String> inSql = new HashMap<>();
        Matcher m = Pattern.compile("\\('([a-z0-9]+)',\\s+'([a-z0-9./+-]+)'\\)").matcher(sql);
        while (m.find()) inSql.put(m.group(1), m.group(2));
        assertThat(inSql).isEqualTo(FileTypes.BY_EXTENSION);
    }

    private MaterialDto upload(String name, String type, String title) {
        return service.upload(lecture, new MockMultipartFile("file", name, type, new byte[]{1, 2, 3}), title, " ", "staff");
    }
}
