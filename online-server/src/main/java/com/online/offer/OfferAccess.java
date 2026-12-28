package com.online.offer;

import com.online.enrollment.Enrollment;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * A student who used an offer's code owns the OFFER, not the lectures that were
 * in it that day (owner's rule, 2026-12-28): they see what is in it now. So
 * after every change of its contents the buyers' access follows, both ways.
 *
 * Every access check reads `enrollment`, so that is what is kept in step. Left
 * alone on purpose: a lecture the student has by another way (its own code, by
 * hand, free) and one that staff took back from that student.
 */
@Component
public class OfferAccess {

    private final NamedParameterJdbcTemplate jdbc;

    public OfferAccess(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Held (to commit) while an offer's code is spent: the contents can't change
     * between reading them and becoming a buyer, or that student would keep the old list.
     */
    public void holdContents() {
        lock("pg_advisory_xact_lock_shared");
    }

    /** Held (to commit) while an offer's contents change: waits for codes being spent, then sees their buyers. */
    public void changeContents() {
        lock("pg_advisory_xact_lock");
    }

    /** Brings every buyer of this offer in step with what is in it now. Call inside the change's transaction, after writing it. */
    public void sync(UUID offerId) {
        MapSqlParameterSource p = new MapSqlParameterSource("o", offerId).addValue("actor", Enrollment.OFFER_ACTOR);
        // Out of the offer: closed, unless another offer the student bought still holds it.
        jdbc.update("""
                with gone as (
                    select e.id,
                           (select v2.id from voucher v2
                            join offer_lecture ol2 on ol2.offer_id = v2.offer_id and ol2.lecture_id = e.lecture_id
                            where v2.redeemed_by = e.user_id and v2.status = 'used'
                            order by v2.redeemed_at limit 1) as other_code
                    from enrollment e
                    join voucher v on v.id = e.voucher_id
                    where v.offer_id = :o and e.source = 'offer' and e.status = 'active'
                      and not exists (select 1 from offer_lecture ol where ol.offer_id = :o and ol.lecture_id = e.lecture_id)
                )
                update enrollment e
                set voucher_id = coalesce(g.other_code, e.voucher_id),
                    status     = case when g.other_code is null then 'revoked' else 'active' end,
                    revoked_by = case when g.other_code is null then :actor else e.revoked_by end,
                    revoked_at = case when g.other_code is null then now() else e.revoked_at end,
                    updated_at = now()
                from gone g
                where e.id = g.id""", p);
        // In the offer: open for every buyer. One closed above on an earlier change opens
        // again as the purchase it was; any other existing row is left as it is.
        jdbc.update("""
                insert into enrollment (id, user_id, lecture_id, source, voucher_id, status, created_at, updated_at)
                select gen_random_uuid(), b.user_id, ol.lecture_id, 'offer', b.voucher_id, 'active', now(), now()
                from (select distinct on (redeemed_by) redeemed_by as user_id, id as voucher_id
                      from voucher
                      where offer_id = :o and status = 'used' and redeemed_by is not null
                      order by redeemed_by, redeemed_at desc) b
                cross join offer_lecture ol
                where ol.offer_id = :o
                on conflict (user_id, lecture_id) do update
                set status = 'active', source = 'offer', voucher_id = excluded.voucher_id, updated_at = now()
                where enrollment.status = 'revoked' and enrollment.revoked_by = :actor""", p);
    }

    private void lock(String function) {
        jdbc.query("select " + function + "(hashtext('offer-contents'))", (ResultSetExtractor<Void>) rs -> null);
    }
}
