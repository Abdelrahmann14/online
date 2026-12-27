package com.online.voucher;

import com.online.catalog.grade.GradeRepository;
import com.online.common.exception.BusinessRuleException;
import com.online.offer.repository.OfferRepository;
import com.online.voucher.VoucherService.CodeFilter;
import com.online.voucher.repository.VoucherBatchRepository;
import com.online.voucher.repository.VoucherRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** D: «إيقاف الكل» stops exactly the unused codes matching the applied filters. */
class VoucherVoidTest {

    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final VoucherRepository vouchers = mock(VoucherRepository.class);
    private final VoucherService service = new VoucherService(vouchers, mock(VoucherBatchRepository.class),
            mock(OfferRepository.class), mock(GradeRepository.class), jdbc);

    private final UUID grade = UUID.randomUUID();
    private final Instant from = Instant.parse("2026-12-01T00:00:00Z");
    private final Instant to = Instant.parse("2026-12-08T00:00:00Z");
    private final CodeFilter filter = new CodeFilter(null, "used" /* ignored: forced to unused */, grade, "staff-1",
            null, null, from, to);

    @Test
    void voidsEveryMatchingUnusedCodeServerSide() {
        List<UUID> matching = List.of(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<SqlParameterSource> params = ArgumentCaptor.forClass(SqlParameterSource.class);
        when(jdbc.queryForList(sql.capture(), params.capture(), eq(UUID.class))).thenReturn(matching);
        when(jdbc.update(anyString(), any(SqlParameterSource.class))).thenReturn(3);

        int n = service.voidMatching(filter, 3L, "admin-1");

        assertThat(n).isEqualTo(3);
        String select = sql.getValue();
        assertThat(select).endsWith("and status = 'unused' order by id for update").contains("v.status = :status")
                .contains("coalesce(v.grade_id, uc.grade_id, o.grade_id) = :grade")
                .contains("v.created_by = :creator").contains("v.created_at >= :from").contains("v.created_at < :to");
        MapSqlParameterSource p = (MapSqlParameterSource) params.getValue();
        assertThat(p.getValue("status")).isEqualTo("unused");
        assertThat(p.getValue("grade")).isEqualTo(grade);
        assertThat(p.getValue("creator")).isEqualTo("staff-1");

        ArgumentCaptor<String> update = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<SqlParameterSource> updateParams = ArgumentCaptor.forClass(SqlParameterSource.class);
        verify(jdbc).update(update.capture(), updateParams.capture());
        assertThat(update.getValue()).contains("status = 'void'").contains("voided_by = :a")
                .contains("id in (:ids) and status = 'unused'");
        assertThat(((MapSqlParameterSource) updateParams.getValue()).getValue("ids")).isEqualTo(matching);
        assertThat(((MapSqlParameterSource) updateParams.getValue()).getValue("a")).isEqualTo("admin-1");
    }

    @Test
    void aChangedCountSinceTheConfirmStopsNothing() {
        when(jdbc.queryForList(anyString(), any(SqlParameterSource.class), eq(UUID.class)))
                .thenReturn(List.of(UUID.randomUUID(), UUID.randomUUID()));

        assertThatThrownBy(() -> service.voidMatching(filter, 3L, "admin-1"))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("تغيّر عدد الأكواد");
        verify(jdbc, never()).update(anyString(), any(SqlParameterSource.class));
    }

    @Test
    void withoutTheCountTheConfirmShowedNothingIsStopped() {
        assertThatThrownBy(() -> service.voidMatching(filter, null, "admin-1")).isInstanceOf(BusinessRuleException.class);
        verify(jdbc, never()).update(anyString(), any(SqlParameterSource.class));
    }

    @Test
    void manyCodesAreStoppedInSeveralStatements() {
        List<UUID> matching = java.util.stream.IntStream.range(0, 25_000).mapToObj(i -> UUID.randomUUID()).toList();
        when(jdbc.queryForList(anyString(), any(SqlParameterSource.class), eq(UUID.class))).thenReturn(matching);
        when(jdbc.update(anyString(), any(SqlParameterSource.class))).thenAnswer(inv ->
                ((List<?>) ((MapSqlParameterSource) inv.getArgument(1)).getValue("ids")).size());

        assertThat(service.voidMatching(filter, 25_000L, "admin-1")).isEqualTo(25_000);
        verify(jdbc, org.mockito.Mockito.times(3)).update(anyString(), any(SqlParameterSource.class));
    }

    @Test
    void aUsedOrStoppedCodeCannotBeStopped() {
        UUID id = UUID.randomUUID();
        when(jdbc.update(anyString(), any(SqlParameterSource.class))).thenReturn(0);
        when(vouchers.existsById(id)).thenReturn(true);
        assertThatThrownBy(() -> service.voidOne(id, "admin-1"))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("لا يمكن إيقاف");
    }
}
