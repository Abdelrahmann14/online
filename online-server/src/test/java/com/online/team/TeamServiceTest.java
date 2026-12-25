package com.online.team;

import com.online.common.exception.BusinessRuleException;
import com.online.common.storage.ImageSanitizer;
import com.online.team.TeamDtos.MemberBody;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class TeamServiceTest {

    private final List<TeamMember> rows = new ArrayList<>();
    private TeamService service;

    @BeforeEach
    void setUp() {
        TeamMemberRepository members = mock(TeamMemberRepository.class);
        when(members.findAll()).thenReturn(rows);
        when(members.save(any(TeamMember.class))).thenAnswer(inv -> {
            TeamMember m = inv.getArgument(0);
            if (!rows.contains(m)) rows.add(m);
            return m;
        });
        service = new TeamService(members, mock(TeamPhotoRepository.class), mock(ImageSanitizer.class));
    }

    @Test
    void newPeopleJoinAtTheEndWithCleanText() {
        service.create(new MemberBody("  أول   شخص ", " ", "سطر  أول \r\n\r\n  سطر تاني ", true));
        service.create(new MemberBody("تاني", "متابعة", "وصف", false));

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
        service.create(new MemberBody("أ", null, "وصف", true));
        service.create(new MemberBody("ب", null, "وصف", true));
        UUID a = rows.get(0).getId(), b = rows.get(1).getId();

        service.reorder(List.of(b, a));
        assertThat(rows.get(0).getSortOrder()).isEqualTo(2);
        assertThat(rows.get(1).getSortOrder()).isEqualTo(1);

        for (List<UUID> bad : List.of(List.of(a), List.of(a, a), List.of(a, UUID.randomUUID()))) {
            assertThatThrownBy(() -> service.reorder(bad)).isInstanceOf(BusinessRuleException.class)
                    .satisfies(e -> assertThat(((BusinessRuleException) e).getStatus()).isEqualTo(HttpStatus.CONFLICT));
        }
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
