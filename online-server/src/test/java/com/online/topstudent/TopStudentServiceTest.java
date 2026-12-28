package com.online.topstudent;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import com.online.topstudent.TopStudentDtos.StudentAdmin;
import com.online.topstudent.TopStudentDtos.StudentChange;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class TopStudentServiceTest {

    private static final MockMultipartFile FILE = new MockMultipartFile("file", new byte[]{1});

    private final List<TopStudent> rows = new ArrayList<>();
    private final Map<UUID, TopStudentPhoto> pictures = new HashMap<>();
    private final TopStudentsSection section = mock(TopStudentsSection.class);
    private TopStudentService service;

    @BeforeEach
    void setUp() {
        TopStudentRepository students = mock(TopStudentRepository.class);
        when(students.count()).thenAnswer(i -> (long) rows.size());
        when(students.findById(any())).thenAnswer(i -> rows.stream().filter(s -> s.getId().equals(i.getArgument(0))).findFirst());
        when(students.findAllByOrderByCreatedAtAscIdAsc()).thenReturn(rows);
        when(students.findByActiveTrueOrderByCreatedAtAscIdAsc())
                .thenAnswer(i -> rows.stream().filter(TopStudent::isActive).toList());
        when(students.save(any())).thenAnswer(i -> {
            if (!rows.contains(i.<TopStudent>getArgument(0))) rows.add(i.getArgument(0));
            return i.getArgument(0);
        });
        TopStudentPhotoRepository photos = mock(TopStudentPhotoRepository.class);
        when(photos.findById(any())).thenAnswer(i -> Optional.ofNullable(pictures.get(i.<UUID>getArgument(0))));
        when(photos.save(any())).thenAnswer(i -> {
            TopStudentPhoto p = i.getArgument(0);
            pictures.put(p.getStudentId(), p);
            return p;
        });
        ImageSanitizer sanitizer = mock(ImageSanitizer.class);
        when(sanitizer.toJpeg(any(), anyInt(), anyInt())).thenReturn(new byte[]{7});
        when(section.visible()).thenReturn(true);
        service = new TopStudentService(students, photos, section, sanitizer, mock(PlatformTransactionManager.class));
    }

    @Test
    void aStudentIsAddedWithNameAndPhotoTogether() {
        StudentAdmin s = service.create("  أحمد   محمود ", FILE);
        assertThat(s.name()).isEqualTo("أحمد محمود");
        assertThat(service.publicList()).extracting("name").containsExactly("أحمد محمود");
        assertThat(service.publicPhoto(s.id())).containsExactly(7);
    }

    @Test
    void aNameIsNeededAndHasAnEnd() {
        assertThatThrownBy(() -> service.create("  ", FILE)).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.create("س".repeat(81), FILE)).isInstanceOf(BusinessRuleException.class);
        assertThat(rows).isEmpty();
    }

    @Test
    void hidingAStudentHidesTheirPhotoToo() {
        UUID id = service.create("سارة", FILE).id();
        service.update(id, new StudentChange(null, false));
        assertThat(service.publicList()).isEmpty();
        assertThatThrownBy(() -> service.publicPhoto(id)).isInstanceOf(ResourceNotFoundException.class);
        assertThat(service.photo(id)).containsExactly(7); // staff still see it
        assertThat(service.all().students()).extracting("name").containsExactly("سارة");
    }

    @Test
    void hidingThePartHidesEverybody() {
        UUID id = service.create("سارة", FILE).id();
        when(section.visible()).thenReturn(false);
        assertThat(service.publicList()).isEmpty();
        assertThatThrownBy(() -> service.publicPhoto(id)).isInstanceOf(ResourceNotFoundException.class);
        assertThat(service.all().visible()).isFalse();
        assertThat(service.all().students()).hasSize(1);
    }

    @Test
    void renamingAndHidingDoNotUndoEachOther() {
        UUID id = service.create("سارة", FILE).id();
        service.update(id, new StudentChange(null, false));
        StudentAdmin s = service.update(id, new StudentChange("سارة علي", null));
        assertThat(s.name()).isEqualTo("سارة علي");
        assertThat(s.active()).isFalse();
    }

    @Test
    void thereIsALimit() {
        for (int i = 0; i < TopStudentService.MAX_STUDENTS; i++) service.create("طالب " + i, FILE);
        assertThatThrownBy(() -> service.create("واحد زيادة", FILE)).isInstanceOf(BusinessRuleException.class);
    }
}
