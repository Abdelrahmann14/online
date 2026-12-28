package com.online.catalog.browse;

import com.online.catalog.browse.CatalogDtos.Notice;
import com.online.catalog.browse.CatalogDtos.NewLectures;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Everything new for the student's header bell, derived (no per-student rows)
 * from what students of their grade can see right now:
 * <ul>
 *   <li>course  - an active course, from when it was published;</li>
 *   <li>lecture - an active lecture of an active course, once it holds content;</li>
 *   <li>offer   - an active offer holding at least one visible lecture;</li>
 *   <li>item    - a video / exam / file added to a visible lecture after it was
 *                 announced (the first batch rides on the lecture's notice), for
 *                 students who can open it (enrolled, or the lecture is free:
 *                 price 0, or any lecture of a center course).</li>
 * </ul>
 * Being derived, anything deleted or switched off drops out by itself. Only the
 * last 30 days, nothing from before signup. Unread = after
 * app_user.lectures_seen_at (or signup when never cleared).
 */
@Service
public class NewLectureService {

    private static final int LIMIT = 30;

    private final NamedParameterJdbcTemplate jdbc;

    public NewLectureService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * When a lecture item counts as announced (alias i): published, and an
     * exam only once it has questions. Drafts are never announced; an item is
     * announced at its published_at, so publishing a draft announces it then.
     */
    static final String ANNOUNCED = "i.published_at is not null"
            + " and (i.type <> 'exam' or exists (select 1 from question q where q.exam_item_id = i.id))";

    @Transactional(readOnly = true)
    public NewLectures recent(UUID userId) {
        // Every feed branch applies the 30-day window (me.since) itself, so only
        // recent items/files are read instead of the grade's whole history. lec
        // stays unwindowed: offers and later items need every visible lecture.
        String sql = """
                with me as (
                    select id, grade_id,
                           coalesce(lectures_seen_at, created_at) as seen,
                           greatest(created_at, now() - interval '30 days') as since
                    from app_user where id = :uid
                ),
                lec as (
                    select l.id, l.name, case when c.type = 'center' then 0 else l.price end as price,
                           c.id as course_id, c.name as course_name, c.type as course_type,
                           greatest(l.published_at, coalesce(c.published_at, c.created_at), n.first_at) as at,
                           exists (select 1 from enrollment e
                                   where e.user_id = me.id and e.lecture_id = l.id and e.status = 'active') as enrolled
                    from me
                    join course c on c.grade_id = me.grade_id and c.status = 'active'
                    join lecture l on l.course_id = c.id and l.status = 'active' and l.published_at is not null
                    cross join lateral (
                        select least((select min(i.published_at) from lecture_item i
                                      where i.lecture_id = l.id and %s),
                                     (select min(m.created_at) from material m where m.lecture_id = l.id)) as first_at
                    ) n
                    where n.first_at is not null
                ),
                feed as (
                    select 'lecture' as kind, lec.id, lec.name as title, null::text as item_type,
                           lec.id as lecture_id, lec.name as lecture_name,
                           lec.course_id, lec.course_name, lec.course_type, lec.price, lec.at, lec.enrolled
                    from lec cross join me
                    where lec.at > me.since
                  union all
                    select 'course', c.id, c.name, null, null, null, c.id, c.name, c.type, null,
                           coalesce(c.published_at, c.created_at), false
                    from me join course c on c.grade_id = me.grade_id and c.status = 'active'
                    where coalesce(c.published_at, c.created_at) > me.since
                  union all
                    select 'offer', o.id, o.name, null, null, null, null, null, null,
                           greatest(o.price - coalesce(o.discount, 0), 0),
                           coalesce(o.published_at, o.created_at), false
                    from me join offer o on o.grade_id = me.grade_id and o.status = 'active'
                    where coalesce(o.published_at, o.created_at) > me.since
                      and exists (select 1 from offer_lecture ol join lec on lec.id = ol.lecture_id
                                  where ol.offer_id = o.id)
                  union all
                    select 'item', i.id, coalesce(nullif(trim(v.title), ''), x.name, 'محتوى جديد'), i.type,
                           lec.id, lec.name, lec.course_id, lec.course_name, lec.course_type, null,
                           i.published_at, lec.enrolled
                    from lec cross join me
                    join lecture_item i on i.lecture_id = lec.id and %s
                         and i.published_at > greatest(lec.at + interval '15 minutes', me.since)
                    left join video v on v.lecture_item_id = i.id
                    left join exam x on x.lecture_item_id = i.id
                    where lec.enrolled or lec.price = 0
                  union all
                    select 'item', m.id, m.title, 'file',
                           lec.id, lec.name, lec.course_id, lec.course_name, lec.course_type, null,
                           m.created_at, lec.enrolled
                    from lec cross join me
                    join material m on m.lecture_id = lec.id
                         and m.created_at > greatest(lec.at + interval '15 minutes', me.since)
                    where lec.enrolled or lec.price = 0
                )
                select f.*, f.at > me.seen as unread,
                       count(*) filter (where f.at > me.seen) over () as unread_total
                from feed f cross join me
                order by f.at desc
                limit :limit""".formatted(ANNOUNCED, ANNOUNCED);
        long[] unread = {0};
        List<Notice> items = jdbc.query(sql, new MapSqlParameterSource("uid", userId).addValue("limit", LIMIT), (rs, i) -> {
            unread[0] = rs.getLong("unread_total");
            return new Notice(
                    rs.getString("kind"),
                    rs.getObject("id", UUID.class),
                    rs.getString("title"),
                    rs.getString("item_type"),
                    rs.getObject("lecture_id", UUID.class),
                    rs.getString("lecture_name"),
                    rs.getObject("course_id", UUID.class),
                    rs.getString("course_name"),
                    rs.getString("course_type"),
                    rs.getBigDecimal("price"),
                    rs.getTimestamp("at").toInstant(),
                    rs.getBoolean("enrolled"),
                    !rs.getBoolean("unread"));
        });
        return new NewLectures(unread[0], items);
    }

    /**
     * Clears the «جديد» notices up to {@code until}, the newest one the student
     * was shown (null: up to now), so one that arrived meanwhile stays unread.
     * The mark never moves back or into the future.
     */
    @Transactional
    public void markAllSeen(UUID userId, Instant until) {
        jdbc.update("""
                update app_user
                set lectures_seen_at = greatest(lectures_seen_at, least(:until, now()))
                where id = :uid""",
                new MapSqlParameterSource("uid", userId)
                        .addValue("until", Timestamp.from(until == null ? Instant.now() : until)));
    }
}
