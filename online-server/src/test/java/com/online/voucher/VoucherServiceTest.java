package com.online.voucher;

import com.online.common.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class VoucherServiceTest {

    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final VoucherService service = new VoucherService(null, null, null, null, jdbc);

    /** The codes each collision lookup asked about, copied (the service reuses its set). */
    private final List<List<String>> asked = new ArrayList<>();

    @SuppressWarnings("unchecked")
    private static List<String> codesOf(SqlParameterSource p) {
        return new ArrayList<>((Collection<String>) p.getValue("codes"));
    }

    @Test
    void codesThatAlreadyExistAreDrawnAgainAndOnlyTheyAreCheckedAgain() {
        // First lookup: 3 of the 10 codes exist already; the redraws are free.
        when(jdbc.queryForList(anyString(), any(SqlParameterSource.class), eq(String.class))).thenAnswer(inv -> {
            List<String> codes = codesOf(inv.getArgument(1));
            asked.add(codes);
            return asked.size() == 1 ? codes.subList(0, 3) : List.of();
        });

        List<String> codes = service.uniqueCodes(10);

        assertThat(asked).hasSize(2);
        assertThat(asked.get(0)).hasSize(10);
        assertThat(asked.get(1)).hasSize(3);
        assertThat(codes).hasSize(10).doesNotHaveDuplicates()
                .doesNotContainAnyElementsOf(asked.get(0).subList(0, 3))
                .containsAll(asked.get(0).subList(3, 10))
                .containsAll(asked.get(1))
                .allMatch(c -> c.matches("[A-HJ-NP-Z2-9]{10}"));
    }

    @Test
    void searchTextIsMatchedLiterally() {
        // «إيقاف الكل» stops what the search matches: a typed _ or % must not match everything.
        assertThat(VoucherService.contains("50%_off\\")).isEqualTo("%50\\%\\_off\\\\%");
        assertThat(VoucherService.contains("محمد")).isEqualTo("%محمد%");
    }

    @Test
    void givesUpWhenEveryRoundCollides() {
        when(jdbc.queryForList(anyString(), any(SqlParameterSource.class), eq(String.class)))
                .thenAnswer(inv -> codesOf(inv.getArgument(1)));

        assertThatThrownBy(() -> service.uniqueCodes(5)).isInstanceOf(BusinessRuleException.class);
        verify(jdbc, times(12)).queryForList(anyString(), any(SqlParameterSource.class), eq(String.class));
    }
}
