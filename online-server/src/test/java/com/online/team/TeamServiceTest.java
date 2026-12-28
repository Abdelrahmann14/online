package com.online.team;

import com.online.common.exception.BusinessRuleException;
import com.online.common.exception.ResourceNotFoundException;
import com.online.common.storage.ImageSanitizer;
import com.online.team.TeamDtos.MemberBody;
import com.online.team.TeamDtos.Seen;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class TeamServiceTest {

    private final List<TeamMember> rows = new ArrayList<>();
    private final TeamPhotoRepository photos = mock(TeamPhotoRepository.class);
    private final ImageSanitizer sanitizer = mock(ImageSanitizer.class);
    private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
    private TeamService service;

    @BeforeEach
    void setUp() {
        TeamMemberRepository members = mock(TeamMemberRepository.class);
        when(members.findAll()).thenReturn(rows);
        when(members.findAllForUpdate()).thenReturn(rows);
        when(members.findById(any())).thenAnswer(inv -> byId(inv.getArgument(0)));
        when(members.findByIdForUpdate(any())).thenAnswer(inv -> byId(inv.getArgument(0)));
        when(members.save(any(TeamMember.class))).thenAnswer(inv -> {
            TeamMember m = inv.getArgument(0);
            if (!rows.contains(m)) rows.add(m);
            return m;
        });
        service = new TeamService(members, photos, sanitizer, transactions);
    }

    private Optional<TeamMember> byId(UUID id) {
        return rows.stream().filter(m -> m.getId().equals(id)).findFirst();
    }

    private static MemberBody body(String name, String bio, Seen seen) {
        return new MemberBody(name, null, bio, true, seen);
    }

    @Test
    void newPeopleJoinAtTheEndWithCleanText() {
        service.create(new MemberBody("  أول   شخص ", " ", "سطر  أول \r\n\r\n  سطر تاني ", true, null));
        service.create(new MemberBody("تاني", "متابعة", "وصف", false, null));

        TeamMember first = rows.get(0);
        assertThat(first.getName()).isEqualTo("أول شخص");
        assertThat(first.getJob()).isNull();
        assertThat(first.getBio()).isEqualTo("سطر أول\nسطر تاني");
        assertThat(first.getPhotoUpdatedAt()).isNull();
        assertThat(rows).extracting(TeamMember::getSortOrder).containsExactly(1, 2);
        assertThat(rows.get(1).isActive()).isFalse();
    }

    @Test
    void reorderNeedsExactlyTheCurrentPeople() {
        service.create(body("أ", "وصف", null));
        service.create(body("ب", "وصف", null));
        UUID a = rows.get(0).getId(), b = rows.get(1).getId();

        service.reorder(List.of(b, a), List.of(a, b));
        assertThat(rows.get(0).getSortOrder()).isEqualTo(2);
        assertThat(rows.get(1).getSortOrder()).isEqualTo(1);

        // Someone still looking at the old order would undo that move without knowing.
        assertThatThrownBy(() -> service.reorder(List.of(a, b), List.of(a, b)))
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.CONFLICT));

        for (List<UUID> bad : List.of(List.of(a), List.of(a, a), List.of(a, UUID.randomUUID()))) {
            assertThatThrownBy(() -> service.reorder(bad, null)).isInstanceOf(BusinessRuleException.class)
                    .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.CONFLICT));
        }
    }

    /** Two people open the same form: the second to save is told, and may still insist. */
    @Test
    void aColleaguesNewerEditIsNotUndoneUnseen() {
        service.create(body("سارة", "وصف", null));
        TeamMember m = rows.get(0);
        Seen opened = new Seen("سارة", null, "وصف", true);

        service.update(m.getId(), body("سارة", "وصف من الأول", opened));
        assertThatThrownBy(() -> service.update(m.getId(), body("سارة", "وصف من الثاني", opened)))
                .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.CONFLICT));
        assertThat(m.getBio()).isEqualTo("وصف من الأول");

        // The same form sent twice (its first answer was lost) is not a conflict.
        service.update(m.getId(), body("سارة", " وصف من  الأول", opened));

        service.update(m.getId(), body("سارة", "وصف من الثاني", new Seen("سارة", null, "وصف من الأول", true)));
        assertThat(m.getBio()).isEqualTo("وصف من الثاني");
    }

    @Test
    void hidingSomeoneTouchesNothingElseAndHidesTheirPhoto() {
        service.create(body("سارة", "وصف", null));
        TeamMember m = rows.get(0);
        TeamPhoto photo = new TeamPhoto();
        when(photos.findById(m.getId())).thenReturn(Optional.of(photo));
        assertThat(service.publicPhoto(m.getId())).isSameAs(photo);

        service.setActive(m.getId(), false);

        assertThat(m.getName()).isEqualTo("سارة");
        assertThat(m.getBio()).isEqualTo("وصف");
        assertThatThrownBy(() -> service.publicPhoto(m.getId())).isInstanceOf(ResourceNotFoundException.class);
        assertThat(service.photo(m.getId())).isSameAs(photo); // the dashboard still shows it
        assertThatThrownBy(() -> service.publicPhoto(UUID.randomUUID())).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void thePictureIsPreparedBeforeTheDatabaseIsTouched() {
        service.create(body("سارة", "وصف", null));
        when(sanitizer.toJpeg(any(), anyInt(), anyInt())).thenReturn(new byte[]{1});

        service.setPhoto(rows.get(0).getId(), new MockMultipartFile("file", new byte[]{2}));

        var order = inOrder(sanitizer, transactions);
        order.verify(sanitizer).toJpeg(any(), anyInt(), anyInt());
        order.verify(transactions).getTransaction(any());
        assertThat(rows.get(0).getPhotoUpdatedAt()).isNotNull();
    }

    @Test
    void theTeamHasAnEnd() {
        for (int i = 0; i < TeamService.MAX_PEOPLE; i++) service.create(body("شخص " + i, "وصف", null));
        assertThatThrownBy(() -> service.create(body("زيادة", "وصف", null))).isInstanceOf(BusinessRuleException.class);
        assertThat(rows).hasSize(TeamService.MAX_PEOPLE);
    }

    /** Every dashboard endpoint asks for a team permission. */
    @Test
    void everyDashboardEndpointIsGated() {
        assertThat(TeamController.class.getDeclaredMethods())
                .filteredOn(m -> java.lang.reflect.Modifier.isPublic(m.getModifiers()))
                .isNotEmpty()
                .allSatisfy(m -> assertThat(m.getAnnotation(PreAuthorize.class)).isNotNull()
                        .satisfies(p -> assertThat(p.value()).contains(":team")));
    }
}
