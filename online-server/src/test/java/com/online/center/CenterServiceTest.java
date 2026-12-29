package com.online.center;

import com.online.catalog.grade.Grade;
import com.online.catalog.grade.GradeRepository;
import com.online.center.CenterDtos.CenterBody;
import com.online.center.CenterDtos.CenterFields;
import com.online.center.CenterDtos.PublicCenter;
import com.online.center.CenterDtos.TimeBody;
import com.online.center.CenterDtos.TimeFields;
import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.FieldValidationException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CenterServiceTest {

    private static final String MAP = "https://maps.app.goo.gl/AbC";

    private final List<Center> rows = new ArrayList<>();
    private final List<CenterTime> slots = new ArrayList<>();
    private final List<Grade> allGrades = new ArrayList<>();
    private final CenterPhotoRepository photos = mock(CenterPhotoRepository.class);
    private final ImageSanitizer sanitizer = mock(ImageSanitizer.class);
    private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
    private CenterService service;

    @BeforeEach
    void setUp() {
        CenterRepository centers = mock(CenterRepository.class);
        when(centers.findAll()).thenReturn(rows);
        when(centers.findAllForUpdate()).thenReturn(rows);
        when(centers.findAllByOrderBySortOrderAscCreatedAtAsc()).thenAnswer(i -> sorted(false));
        when(centers.findByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenAnswer(i -> sorted(true));
        when(centers.findById(any())).thenAnswer(i -> byId(i.getArgument(0)));
        when(centers.findByIdForUpdate(any())).thenAnswer(i -> byId(i.getArgument(0)));
        when(centers.existsById(any())).thenAnswer(i -> byId(i.getArgument(0)).isPresent());
        when(centers.save(any(Center.class))).thenAnswer(i -> {
            Center c = i.getArgument(0);
            if (!rows.contains(c)) rows.add(c);
            return c;
        });
        doAnswer(i -> rows.remove(i.<Center>getArgument(0))).when(centers).delete(any());

        CenterTimeRepository times = mock(CenterTimeRepository.class);
        when(times.findAll()).thenReturn(slots);
        when(times.findAllByOrderByStartMinuteAscCreatedAtAsc()).thenAnswer(i ->
                slots.stream().sorted(Comparator.comparingInt(CenterTime::getStartMinute)).toList());
        when(times.count()).thenAnswer(i -> (long) slots.size());
        when(times.countByCenterId(any())).thenAnswer(i ->
                slots.stream().filter(t -> t.getCenterId().equals(i.getArgument(0))).count());
        when(times.findByIdForUpdate(any())).thenAnswer(i ->
                slots.stream().filter(t -> t.getId().equals(i.getArgument(0))).findFirst());
        when(times.save(any(CenterTime.class))).thenAnswer(i -> {
            CenterTime t = i.getArgument(0);
            if (!slots.contains(t)) slots.add(t);
            return t;
        });
        doAnswer(i -> slots.remove(i.<CenterTime>getArgument(0))).when(times).delete(any());

        GradeRepository grades = mock(GradeRepository.class);
        when(grades.findAll()).thenReturn(allGrades);
        when(grades.findByActiveTrueOrderBySortOrderAsc()).thenAnswer(i -> allGrades.stream().filter(Grade::isActive).toList());
        when(grades.existsById(any())).thenAnswer(i -> allGrades.stream().anyMatch(g -> g.getId().equals(i.getArgument(0))));

        service = new CenterService(centers, photos, times, grades, sanitizer, transactions);
    }

    private List<Center> sorted(boolean shownOnly) {
        return rows.stream().filter(c -> !shownOnly || c.isActive()).sorted(Comparator.comparingInt(Center::getSortOrder)).toList();
    }

    private Optional<Center> byId(UUID id) {
        return rows.stream().filter(c -> c.getId().equals(id)).findFirst();
    }

    private UUID center(String name) {
        return service.create(new CenterBody(name, "عنوان", MAP, true, null)).id();
    }

    private UUID grade(String label) {
        Grade g = new Grade();
        g.setLabelAr(label);
        allGrades.add(g);
        return g.getId();
    }

    private static TimeBody time(UUID center, UUID grade, List<Integer> days, int start, int end, TimeFields seen) {
        return new TimeBody(center, grade, days, start, end, null, seen);
    }

    @Test
    void newCentersJoinAtTheEndWithCleanTextAndOnlyTheLink() {
        service.create(new CenterBody("  سنتر   النور ", " شارع \n الجمهورية ", "سنتر النور\nhttps://maps.app.goo.gl/AbC", true, null));
        center("التاني");

        assertThat(rows.get(0).getName()).isEqualTo("سنتر النور");
        assertThat(rows.get(0).getAddress()).isEqualTo("شارع الجمهورية");
        assertThat(rows.get(0).getMapUrl()).isEqualTo(MAP);
        assertThat(rows).extracting(Center::getSortOrder).containsExactly(1, 2);

        assertThatThrownBy(() -> service.create(new CenterBody("سنتر", "عنوان", "https://evil.com/maps", true, null)))
                .isInstanceOfSatisfying(FieldValidationException.class, e -> assertThat(e.getErrors()).containsKey("map_url"));
        assertThat(rows).hasSize(2);
    }

    /** Two people open the same form: the second to save is told, and may still insist. */
    @Test
    void aColleaguesNewerEditIsNotUndoneUnseen() {
        UUID id = center("سنتر");
        CenterFields opened = new CenterFields("سنتر", "عنوان", MAP, true);

        service.update(id, new CenterBody("سنتر", "عنوان من الأول", MAP, true, opened));
        assertThatThrownBy(() -> service.update(id, new CenterBody("سنتر", "عنوان من الثاني", MAP, true, opened)))
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.CONFLICT));
        // The same form sent twice (its first answer was lost) is not a conflict.
        service.update(id, new CenterBody("سنتر", " عنوان من  الأول", MAP, true, opened));
        assertThat(rows.get(0).getAddress()).isEqualTo("عنوان من الأول");
    }

    @Test
    void aCenterWithTimesIsNotDeleted() {
        UUID id = center("سنتر");
        service.addTime(time(id, grade("الثالث الثانوي"), List.of(0), 960, 1080, null));

        assertThatThrownBy(() -> service.delete(id)).isInstanceOf(BusinessRuleException.class).hasMessageContaining("(1)");
        service.deleteTime(slots.get(0).getId());
        service.delete(id);
        assertThat(rows).isEmpty();
    }

    @Test
    void visitorsSeeOnlyShownCentersAndGrades() {
        UUID first = grade("الأول"), hidden = grade("مخفي"), last = grade("الثالث");
        allGrades.get(1).setActive(false);
        UUID a = center("أ"), b = center("ب");
        service.addTime(time(a, last, List.of(3, 0, 3), 600, 720, null));
        service.addTime(time(a, first, List.of(1), 900, 960, null));
        service.addTime(time(a, hidden, List.of(1), 900, 960, null));
        service.setActive(b, false);

        List<PublicCenter> seen = service.publicList();
        assertThat(seen).extracting(PublicCenter::id).containsExactly(a);
        assertThat(seen.get(0).times()).extracting(CenterDtos.PublicTime::grade).containsExactly("الأول", "الثالث");
        assertThat(seen.get(0).times()).extracting(CenterDtos.PublicTime::grade_order).containsExactly(0, 1);
        assertThat(seen.get(0).times().get(1).days()).containsExactly(0, 3);
        assertThat(service.list()).hasSize(2); // the dashboard still has both
    }

    @Test
    void aTimeEndsAfterItStartsAndPointsAtWhatExists() {
        UUID c = center("سنتر"), g = grade("الأول");
        assertThatThrownBy(() -> service.addTime(time(c, g, List.of(0), 960, 960, null)))
                .isInstanceOfSatisfying(FieldValidationException.class, e -> assertThat(e.getErrors()).containsKey("end"));
        assertThatThrownBy(() -> service.addTime(time(UUID.randomUUID(), g, List.of(0), 960, 1080, null)))
                .isInstanceOfSatisfying(FieldValidationException.class, e -> assertThat(e.getErrors()).containsKey("center_id"));
        assertThatThrownBy(() -> service.addTime(time(c, UUID.randomUUID(), List.of(0), 960, 1080, null)))
                .isInstanceOfSatisfying(FieldValidationException.class, e -> assertThat(e.getErrors()).containsKey("grade_id"));
        assertThat(slots).isEmpty();
    }

    @Test
    void aTimeChangedByAColleagueIsNotUndoneUnseen() {
        UUID c = center("سنتر"), g = grade("الأول");
        service.addTime(time(c, g, List.of(0, 6), 960, 1440, null));
        UUID id = slots.get(0).getId();
        assertThat(slots.get(0).dayList()).containsExactly(0, 6);
        TimeFields opened = TimeFields.of(slots.get(0));

        service.updateTime(id, time(c, g, List.of(2), 960, 1080, opened));
        assertThatThrownBy(() -> service.updateTime(id, time(c, g, List.of(4), 960, 1080, opened)))
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.CONFLICT));
        assertThat(slots.get(0).dayList()).containsExactly(2);
    }

    @Test
    void hidingACenterHidesItsPhoto() {
        UUID id = center("سنتر");
        CenterPhoto photo = new CenterPhoto();
        photo.setImage(new byte[]{1});
        when(photos.findById(id)).thenReturn(Optional.of(photo));
        assertThat(service.publicPhoto(id)).containsExactly(1);

        service.setActive(id, false);
        assertThatThrownBy(() -> service.publicPhoto(id)).isInstanceOf(ResourceNotFoundException.class);
        assertThat(service.photo(id)).containsExactly(1);
    }

    @Test
    void thePictureIsPreparedBeforeTheDatabaseIsTouched() {
        UUID id = center("سنتر");
        when(sanitizer.toJpeg(any(), anyInt(), anyInt())).thenReturn(new byte[]{1});

        assertThat(service.setPhoto(id, new MockMultipartFile("file", new byte[]{2})).photo_version()).isNotNull();
        var order = inOrder(sanitizer, transactions);
        order.verify(sanitizer).toJpeg(any(), anyInt(), anyInt());
        order.verify(transactions).getTransaction(any());

        assertThat(service.removePhoto(id).photo_version()).isNull();
    }

    @Test
    void reorderNeedsExactlyTheCurrentCenters() {
        UUID a = center("أ"), b = center("ب");
        service.reorder(List.of(b, a), List.of(a, b));
        assertThat(service.list()).extracting(CenterDtos.CenterAdmin::id).containsExactly(b, a);
        assertThatThrownBy(() -> service.reorder(List.of(a, b), List.of(a, b))).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.reorder(List.of(a), null)).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void everyDashboardAddressIsGated() {
        assertThat(CenterController.class.getAnnotation(PreAuthorize.class).value()).contains("update:centers");
        assertThat(ScheduleController.class.getAnnotation(PreAuthorize.class).value()).contains("update:schedule");
    }
}
