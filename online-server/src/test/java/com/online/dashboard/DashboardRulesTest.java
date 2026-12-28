package com.online.dashboard;

import com.online.dashboard.DashboardDtos.GradeCodes;
import com.online.dashboard.DashboardDtos.NamedCount;
import com.online.dashboard.DashboardDtos.Ref;
import com.online.dashboard.DashboardService.CodeCount;
import com.online.dashboard.DashboardService.GradeRow;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.security.authentication.TestingAuthenticationToken;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class DashboardRulesTest {

    private final UUID first = UUID.randomUUID();
    private final UUID second = UUID.randomUUID();
    private final List<GradeRow> grades = List.of(new GradeRow(first, "الأول", true), new GradeRow(second, "الثاني", false));

    private static CodeCount codes(UUID grade, String type, String status, boolean gift, long n) {
        return new CodeCount(grade, type, status, gift, n);
    }

    /** A gift code opens only for the student who has it: counted as stock, it hid that the codes had run out. */
    @Test
    void giftCodesAreNotStockToSell() {
        List<CodeCount> codes = List.of(
                codes(first, "grade", "unused", false, 7), codes(first, "grade", "unused", true, 30),
                codes(first, "offer", "unused", false, 50), codes(first, "grade", "used", false, 4),
                codes(first, "grade", "void", false, 9), codes(second, "grade", "unused", false, 2));

        assertThat(DashboardService.lowCodes(codes, grades))
                .containsExactly(new Ref(first.toString(), null, null, "الأول", "7"));
        assertThat(DashboardService.codesByGrade(codes, grades))
                .containsExactly(new GradeCodes("الأول", 7, 4), new GradeCodes("الثاني", 2, 0));
        assertThat(DashboardService.codesByStatus(codes)).containsExactly(new NamedCount("unused", "متاح", 89),
                new NamedCount("used", "مستخدم", 4), new NamedCount("void", "ملغى", 9));
    }

    @Test
    void tenCodesLeftIsNotLowAndNoneIs() {
        assertThat(DashboardService.lowCodes(List.of(codes(first, "grade", "unused", false, 10)), grades)).isEmpty();
        assertThat(DashboardService.lowCodes(List.of(), grades)).hasSize(1);
        assertThat(DashboardService.codesByStatus(List.of())).isEmpty();
    }

    @Test
    void anImpossibleBirthYearShowsNoAge() {
        LocalDate today = LocalDate.of(2026, 12, 28);
        assertThat(DashboardService.age("2010-12-28", today)).isEqualTo(16);
        assertThat(DashboardService.age("2026-12-28", today)).isNull();
        assertThat(DashboardService.age("1890-12-28", today)).isNull();
        assertThat(DashboardService.age("2010-13-40", today)).isNull();
    }

    /** Who may not open the students' list reads the numbers, and no name from any part of the answer. */
    @Test
    void withoutTheStudentsPermissionNoNameLeavesTheDatabase() {
        assertThat(sqlFor("PERM_read:dashboard")).doesNotContain("first_name").doesNotContain("user_field_value");
        assertThat(sqlFor("PERM_read:dashboard", "PERM_read:users")).contains("first_name").contains("user_field_value");
    }

    private static String sqlFor(String... permissions) {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        new DashboardController(new DashboardService(jdbc)).get(30, new TestingAuthenticationToken("u", null, permissions));
        ArgumentCaptor<String> plain = ArgumentCaptor.forClass(String.class);
        verify(jdbc, atLeast(1)).query(plain.capture(), any(RowMapper.class));
        ArgumentCaptor<String> withRange = ArgumentCaptor.forClass(String.class);
        verify(jdbc, atLeast(1)).query(withRange.capture(), any(SqlParameterSource.class), any(RowMapper.class));
        ArgumentCaptor<String> perRow = ArgumentCaptor.forClass(String.class);
        verify(jdbc, atLeast(1)).query(perRow.capture(), any(SqlParameterSource.class),
                any(org.springframework.jdbc.core.RowCallbackHandler.class));
        verify(jdbc, atLeast(1)).queryForObject(anyString(), any(SqlParameterSource.class), any(RowMapper.class));
        return List.of(plain, withRange, perRow).stream().flatMap(c -> c.getAllValues().stream())
                .collect(Collectors.joining("\n"));
    }
}
