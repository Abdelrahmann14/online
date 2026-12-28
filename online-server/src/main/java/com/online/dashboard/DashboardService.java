package com.online.dashboard;

import com.online.dashboard.DashboardDtos.Attention;
import com.online.dashboard.DashboardDtos.Birthday;
import com.online.dashboard.DashboardDtos.Dashboard;
import com.online.dashboard.DashboardDtos.Event;
import com.online.dashboard.DashboardDtos.ExamStat;
import com.online.dashboard.DashboardDtos.ExamSummary;
import com.online.dashboard.DashboardDtos.GradeCodes;
import com.online.dashboard.DashboardDtos.Kpi;
import com.online.dashboard.DashboardDtos.LectureStat;
import com.online.dashboard.DashboardDtos.NamedCount;
import com.online.dashboard.DashboardDtos.Ref;
import com.online.dashboard.DashboardDtos.StudentStat;
import com.online.dashboard.DashboardDtos.Totals;
import com.online.dashboard.DashboardDtos.UpcomingResult;
import com.online.dashboard.DashboardDtos.VideoStat;
import com.online.voucher.VoucherService;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Stream;

/**
 * Read-only aggregations for the admin dashboard. Activity numbers cover the
 * chosen range (7 / 30 / 90 days, Cairo days) and are compared with the range
 * just before it; inventory, stock and to-do items are always "as of now".
 */
@Service
public class DashboardService {

    private static final ZoneId CAIRO = ZoneId.of("Africa/Cairo");
    /** Grade codes left below this, for a grade students can buy in, is flagged. */
    private static final int LOW_CODE_STOCK = 10;

    /**
     * Only the STUDENT role and no permission of their own (as in UserService):
     * staff who try the platform as students are not part of its numbers.
     * Waiting and returned signups are requests, not students yet.
     */
    private static final String IS_STUDENT = """
            (u.status in ('active', 'inactive')
             and u.id in (select ur.user_id from user_role ur join role r on r.id = ur.role_id
                          group by ur.user_id having bool_and(r.name = 'STUDENT'))
             and u.id not in (select up.user_id from user_permission up))""";
    /**
     * The same rule for rows of what people did: add the column that says whose they
     * are. The few who are not students are looked up once, so the range is read by
     * its date; joining every account instead made the busiest counts take seconds.
     */
    private static final String BY_STUDENT = " not in (select u.id from app_user u where not " + IS_STUDENT + ")";
    private static final String NAME = """
            coalesce(nullif(trim(coalesce(u.first_name, '') || ' ' || coalesce(u.second_name, '')), ''), 'بدون اسم')""";
    /** A birthday gift's code (alias v): nobody paid for it, and only its student can use it. */
    private static final String GIFT = "v.created_by is not distinct from '" + VoucherService.BIRTHDAY_ACTOR + "'";
    /** Free for everyone (aliases l, c), whatever a center lecture's price field says. */
    private static final String FREE = "(c.type = 'center' or l.price <= 0)";
    /**
     * How a lecture came to be open (aliases e, l, c). «manual» with nobody on
     * record is a free lecture the student opened, or staff before V49 kept who.
     */
    private static final String ORIGIN = "case when e.source = 'manual' and e.granted_by is null and " + FREE
            + " then 'free' else e.source end";
    private static final String BIRTH_DATE = """
            (select v.value from user_field_value v join signup_field f on f.id = v.field_id
             where v.user_id = u.id and f.type = 'date'
               and (f.field_key = 'birth_date' or f.label like '%ميلاد%')
             order by (f.field_key = 'birth_date') desc, f.sort_order limit 1)""";

    private final NamedParameterJdbcTemplate jdbc;

    public DashboardService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** @param people whether the caller may see who the students are (read:users); without it, numbers only */
    @Transactional(readOnly = true)
    public Dashboard load(int requestedDays, boolean people) {
        int days = requestedDays <= 7 ? 7 : requestedDays <= 30 ? 30 : 90;
        LocalDate today = LocalDate.now(CAIRO);
        LocalDate from = today.minusDays(days - 1L);
        LocalDate prevFrom = from.minusDays(days);
        OffsetDateTime since = from.atStartOfDay(CAIRO).toOffsetDateTime();
        MapSqlParameterSource range = new MapSqlParameterSource("t", since);
        List<CodeCount> codes = codes();
        List<GradeRow> grades = grades();

        return new Dashboard(days, from, today,
                totals(range, codes),
                kpis(prevFrom, days),
                attention(codes, grades),
                studentsByGrade(),
                gender(),
                topLectures(range),
                topVideos(range),
                exams(range),
                codesByGrade(codes, grades),
                codesByStatus(codes),
                enrollmentsBySource(),
                people ? topStudents(range) : List.of(),
                recent(people),
                people ? birthdays(today) : List.of(),
                upcomingResults());
    }

    /* ───────────── totals ───────────── */

    private Totals totals(MapSqlParameterSource range, List<CodeCount> codes) {
        return jdbc.queryForObject("""
                select
                  (select count(*) from app_user u where u.status = 'active' and %1$s) as students,
                  (select count(*) from app_user u where u.created_at >= :t and %1$s) as students_new,
                  -- What they did themselves: a lecture opened for them by staff, or by a
                  -- change of an offer they bought, is not a visit.
                  (select count(*) from app_user u where u.status = 'active' and %1$s and u.id in (
                      select user_id from video_view where viewed_at >= :t
                      union select user_id from video_completion where completed_at >= :t
                      union select user_id from quiz_attempt where submitted_at >= :t
                      union select redeemed_by from voucher where redeemed_at >= :t
                      union select student_id from video_comment where created_at >= :t and not from_staff
                      union select e.user_id from enrollment e
                            join lecture l on l.id = e.lecture_id join course c on c.id = l.course_id
                            where e.created_at >= :t and %2$s = 'free')) as students_active,
                  (select count(*) from app_user u where u.status = 'active' and not %1$s) as staff,
                  (select count(*) from grade where active) as grades,
                  (select count(*) from course where status = 'active' and type = 'online') as courses_online,
                  (select count(*) from course where status = 'active' and type = 'center') as courses_center,
                  (select count(*) from course where status <> 'active') as courses_hidden,
                  (select count(*) from lecture l join course c on c.id = l.course_id
                   where l.status = 'active' and c.status = 'active') as lectures_active,
                  (select count(*) from lecture l join course c on c.id = l.course_id
                   where not (l.status = 'active' and c.status = 'active')) as lectures_hidden,
                  (select count(*) from video) as videos,
                  (select coalesce(sum(duration_seconds), 0) from video) as video_seconds,
                  (select count(*) from exam) as exams,
                  (select count(*) from question) as questions,
                  (select count(*) from material) as materials,
                  (select count(*) from offer where status = 'active') as offers_active,
                  (select count(*) from enrollment e where e.status = 'active' and e.user_id%3$s) as enrollments_active
                """.formatted(IS_STUDENT, ORIGIN, BY_STUDENT), range, (rs, i) -> new Totals(
                rs.getLong("students"), rs.getLong("students_new"), rs.getLong("students_active"),
                rs.getLong("staff"), rs.getLong("grades"), rs.getLong("courses_online"),
                rs.getLong("courses_center"), rs.getLong("courses_hidden"), rs.getLong("lectures_active"),
                rs.getLong("lectures_hidden"), rs.getLong("videos"), rs.getLong("video_seconds"),
                rs.getLong("exams"), rs.getLong("questions"), rs.getLong("materials"),
                rs.getLong("offers_active"), count(codes, c -> true), count(codes, c -> "used".equals(c.status())),
                count(codes, c -> "unused".equals(c.status())), rs.getLong("enrollments_active")));
    }

    /* ───────────── KPIs: range total, previous range, daily series ───────────── */

    private List<Kpi> kpis(LocalDate prevFrom, int days) {
        return List.of(
                kpi("signups", """
                        select u.created_at as ts, 1 as v from app_user u where %s""".formatted(IS_STUDENT), prevFrom, days),
                kpi("enrollments", """
                        select e.created_at as ts, 1 as v from enrollment e where e.user_id%s""".formatted(BY_STUDENT), prevFrom, days),
                // What students bought, once per code on the day it was used: a lecture at its
                // price, an offer at its own price after the discount. Not from the enrolments:
                // a lecture added to an offer later opens for all its buyers, who pay nothing.
                kpi("value", """
                        select v.redeemed_at as ts,
                               case when v.target_type = 'offer' then greatest(o.price - coalesce(o.discount, 0), 0)
                                    when %s then 0 else l.price end as v
                        from voucher v
                        left join offer o on o.id = v.offer_id
                        left join lecture l on l.id = coalesce(v.used_lecture_id, v.lecture_id)
                        left join course c on c.id = l.course_id
                        where not (%s) and v.redeemed_by%s""".formatted(FREE, GIFT, BY_STUDENT), prevFrom, days),
                kpi("codes_used", """
                        select v.redeemed_at as ts, 1 as v from voucher v where v.redeemed_by%s""".formatted(BY_STUDENT), prevFrom, days),
                kpi("views", """
                        select x.viewed_at as ts, 1 as v from video_view x where x.user_id%s""".formatted(BY_STUDENT), prevFrom, days),
                kpi("attempts", """
                        select x.submitted_at as ts, 1 as v from quiz_attempt x where x.user_id%s""".formatted(BY_STUDENT), prevFrom, days),
                kpi("questions", """
                        select x.created_at as ts, 1 as v from video_comment x
                        where not x.from_staff and x.student_id%s""".formatted(BY_STUDENT), prevFrom, days));
    }

    private Kpi kpi(String key, String source, LocalDate prevFrom, int days) {
        double[] buckets = new double[days * 2];
        jdbc.query("""
                        select ((s.ts at time zone 'Africa/Cairo')::date - cast(:d0 as date)) as idx, coalesce(sum(s.v), 0) as v
                        from (%s) s where s.ts >= :t0 group by 1
                        """.formatted(source),
                new MapSqlParameterSource("d0", prevFrom).addValue("t0", prevFrom.atStartOfDay(CAIRO).toOffsetDateTime()),
                rs -> {
                    int i = rs.getInt("idx");
                    if (i >= 0 && i < buckets.length) buckets[i] = rs.getDouble("v");
                });
        double previous = Arrays.stream(buckets, 0, days).sum();
        double[] current = Arrays.copyOfRange(buckets, days, days * 2);
        return new Kpi(key, Arrays.stream(current).sum(), previous, Arrays.stream(current).boxed().toList());
    }

    /* ───────────── what needs the teacher ───────────── */

    private List<Attention> attention(List<CodeCount> codes, List<GradeRow> grades) {
        List<Attention> out = new ArrayList<>();

        // As the inbox's «بانتظار الرد»: threads whose last word is the student's.
        // Opening a question marks it read; it still waits until somebody answers.
        jdbc.query("""
                select count(*) as n, count(distinct t.student_id) as students
                from (select distinct on (student_id, video_item_id) student_id, from_staff
                      from video_comment
                      order by student_id desc, video_item_id desc, created_at desc) t
                where not t.from_staff
                """, new MapSqlParameterSource(), rs -> {
            long n = rs.getLong("n");
            if (n > 0) out.add(new Attention("unanswered", n,
                    List.of(new Ref(null, null, null, null, String.valueOf(rs.getLong("students"))))));
        });

        // A file is content too, and a draft is not there for students.
        examples(out, "empty_lectures", """
                select l.id, l.course_id, l.id as lecture_id, l.name, c.name as detail, count(*) over () as total
                from lecture l join course c on c.id = l.course_id
                where l.status = 'active' and c.status = 'active'
                  and not exists (select 1 from lecture_item li where li.lecture_id = l.id and li.published_at is not null)
                  and not exists (select 1 from material m where m.lecture_id = l.id)
                order by l.created_at desc""");

        // Such an exam is always a draft: it can't be published before it has a question (ItemService).
        examples(out, "exams_no_questions", """
                select e.lecture_item_id as id, l.course_id, l.id as lecture_id, e.name, l.name as detail,
                       count(*) over () as total
                from exam e
                join lecture_item li on li.id = e.lecture_item_id
                join lecture l on l.id = li.lecture_id
                join course c on c.id = l.course_id
                where l.status = 'active' and c.status = 'active'
                  and not exists (select 1 from question q where q.exam_item_id = e.lecture_item_id
                                  and (q.image_updated_at is not null or coalesce(q.text, '') ~ '\\S'))
                order by e.created_at desc""");

        examples(out, "empty_courses", """
                select c.id, c.id as course_id, null as lecture_id, c.name, g.label_ar as detail, count(*) over () as total
                from course c left join grade g on g.id = c.grade_id
                where c.status = 'active'
                  and not exists (select 1 from lecture l where l.course_id = c.id and l.status = 'active')
                order by c.created_at desc""");

        List<Ref> low = lowCodes(codes, grades);
        if (!low.isEmpty()) out.add(new Attention("low_codes", low.size(), low.subList(0, Math.min(4, low.size()))));
        return out;
    }

    /** Adds one kind of to-do when there is any: how many (total), and the first few to jump to. */
    private void examples(List<Attention> out, String key, String sql) {
        long[] total = {0};
        List<Ref> first = jdbc.query(sql + " limit 4", (rs, i) -> {
            total[0] = rs.getLong("total");
            return new Ref(rs.getString("id"), rs.getString("course_id"), rs.getString("lecture_id"),
                    rs.getString("name"), rs.getString("detail"));
        });
        if (!first.isEmpty()) out.add(new Attention(key, total[0], first));
    }

    /* ───────────── people ───────────── */

    private List<NamedCount> studentsByGrade() {
        return jdbc.query("""
                select coalesce(g.id::text, 'none') as key, coalesce(g.label_ar, 'بدون صف') as label, count(*) as n
                from app_user u left join grade g on g.id = u.grade_id
                where u.status = 'active' and %s
                group by g.id, g.label_ar, g.sort_order
                order by g.sort_order nulls last
                """.formatted(IS_STUDENT), (rs, i) -> new NamedCount(rs.getString("key"), rs.getString("label"), rs.getLong("n")));
    }

    private List<NamedCount> gender() {
        return jdbc.query("""
                select coalesce(nullif(u.gender, ''), 'unknown') as key, count(*) as n
                from app_user u where u.status = 'active' and %s
                group by 1 order by n desc
                """.formatted(IS_STUDENT), (rs, i) -> {
            String k = rs.getString("key");
            String label = switch (k) {
                case "male" -> "بنين";
                case "female" -> "بنات";
                default -> "غير محدد";
            };
            return new NamedCount(k, label, rs.getLong("n"));
        });
    }

    private List<StudentStat> topStudents(MapSqlParameterSource range) {
        return jdbc.query("""
                with act as (
                    select user_id, 1 as views, 0 as comps, 0 as atts, null::numeric as score from video_view where viewed_at >= :t
                    union all select user_id, 0, 1, 0, null from video_completion where completed_at >= :t
                    union all select user_id, 0, 0, 1, score_pct from quiz_attempt where submitted_at >= :t
                ), top as (
                    select user_id, sum(views) as views, sum(comps) as comps, sum(atts) as atts, avg(score) as score,
                           sum(views) + 3 * sum(comps) + 5 * sum(atts) as points
                    from act where user_id%s
                    group by user_id order by points desc, user_id limit 5
                )
                select u.id, %s as name, g.label_ar as grade, a.views, a.comps, a.atts, a.score
                from top a join app_user u on u.id = a.user_id left join grade g on g.id = u.grade_id
                order by a.points desc, a.user_id
                """.formatted(BY_STUDENT, NAME), range, (rs, i) -> new StudentStat(rs.getString("id"), rs.getString("name"),
                rs.getString("grade"), rs.getLong("views"), rs.getLong("comps"), rs.getLong("atts"), dbl(rs, "score")));
    }

    /* ───────────── content ───────────── */

    /**
     * Counted like the period's totals: what was opened then, also when it was taken back later.
     * The value is that of the lecture's own codes; one opened with an offer has no price of its own.
     */
    private List<LectureStat> topLectures(MapSqlParameterSource range) {
        return jdbc.query("""
                select l.id, l.course_id, l.name, c.name as course, count(*) as opened,
                       coalesce(sum(case when e.source = 'voucher' and not (%s) and not %s then l.price end), 0) as value
                from enrollment e join lecture l on l.id = e.lecture_id join course c on c.id = l.course_id
                left join voucher v on v.id = e.voucher_id
                where e.created_at >= :t and e.user_id%s
                group by l.id, c.id
                order by opened desc, l.name, l.id
                limit 5
                """.formatted(GIFT, FREE, BY_STUDENT), range, (rs, i) -> new LectureStat(rs.getString("id"), rs.getString("course_id"), rs.getString("name"),
                rs.getString("course"), rs.getLong("opened"), rs.getDouble("value")));
    }

    private List<VideoStat> topVideos(MapSqlParameterSource range) {
        return jdbc.query("""
                with top as (
                    select video_item_id as id, count(*) as views from video_view
                    where viewed_at >= :t and user_id%1$s
                    group by video_item_id order by views desc, video_item_id limit 5
                )
                select t.id, li.lecture_id, l.course_id, coalesce(v.title, 'فيديو') as title, l.name as lecture, t.views,
                       (select count(distinct vv.user_id) from video_view vv
                        where vv.video_item_id = t.id and vv.viewed_at >= :t and vv.user_id%1$s) as viewers,
                       (select count(*) from video_completion vc
                        where vc.video_item_id = t.id and vc.completed_at >= :t and vc.user_id%1$s) as completions
                from top t
                join lecture_item li on li.id = t.id
                left join video v on v.lecture_item_id = li.id
                join lecture l on l.id = li.lecture_id
                order by t.views desc, t.id
                """.formatted(BY_STUDENT), range, (rs, i) -> new VideoStat(rs.getString("id"), rs.getString("lecture_id"), rs.getString("course_id"),
                rs.getString("title"), rs.getString("lecture"), rs.getLong("views"), rs.getLong("viewers"), rs.getLong("completions")));
    }

    private ExamSummary exams(MapSqlParameterSource range) {
        List<ExamStat> hardest = jdbc.query("""
                select e.lecture_item_id as id, l.id as lecture_id, l.course_id, e.name, l.name as lecture,
                       count(*) as attempts, avg(a.score_pct) as avg_score,
                       avg(case when a.passed then 100.0 else 0 end) as pass_rate
                from quiz_attempt a
                join exam e on e.lecture_item_id = a.exam_item_id
                join lecture_item li on li.id = e.lecture_item_id
                join lecture l on l.id = li.lecture_id
                where a.submitted_at >= :t and a.user_id%s
                group by e.lecture_item_id, l.id
                order by avg(a.score_pct) asc nulls last, count(*) desc, e.name
                limit 5
                """.formatted(BY_STUDENT), range, (rs, i) -> new ExamStat(rs.getString("id"), rs.getString("lecture_id"), rs.getString("course_id"),
                rs.getString("name"), rs.getString("lecture"), rs.getLong("attempts"), dbl(rs, "avg_score"), dbl(rs, "pass_rate")));
        return jdbc.queryForObject("""
                select count(*) as attempts, avg(a.score_pct) as avg_score,
                       avg(case when a.passed then 100.0 else 0 end) as pass_rate
                from quiz_attempt a
                where a.submitted_at >= :t and a.user_id%s
                """.formatted(BY_STUDENT), range, (rs, i) -> new ExamSummary(rs.getLong("attempts"), dbl(rs, "avg_score"), dbl(rs, "pass_rate"), hardest));
    }

    /** Only exams students can take or have taken: a draft's date announces nothing. */
    private List<UpcomingResult> upcomingResults() {
        return jdbc.query("""
                select e.name, l.name as lecture, e.result_at
                from exam e join lecture_item li on li.id = e.lecture_item_id join lecture l on l.id = li.lecture_id
                join course c on c.id = l.course_id
                where e.result_mode = 'at_time' and e.result_at > now()
                  and ((li.published_at is not null and l.status = 'active' and c.status = 'active')
                       or exists (select 1 from quiz_attempt a where a.exam_item_id = li.id))
                order by e.result_at
                limit 5
                """, (rs, i) -> new UpcomingResult(rs.getString("name"), rs.getString("lecture"),
                rs.getTimestamp("result_at").toInstant()));
    }

    /* ───────────── codes & sales ───────────── */

    /** How many codes are alike: read once, since every figure about codes is a sum of these. */
    record CodeCount(UUID gradeId, String type, String status, boolean gift, long n) {
        /** What staff made to sell: an unopened birthday gift is not stock. */
        boolean forSale() {
            return "grade".equals(type) && !gift;
        }
    }

    /** @param sells students can buy in it now: an active online course with a paid lecture */
    record GradeRow(UUID id, String label, boolean sells) {}

    private List<CodeCount> codes() {
        return jdbc.query("""
                select v.grade_id, v.target_type, v.status, %s as gift, count(*) as n
                from voucher v group by 1, 2, 3, 4
                """.formatted(GIFT), (rs, i) -> new CodeCount(rs.getObject("grade_id", UUID.class),
                rs.getString("target_type"), rs.getString("status"), rs.getBoolean("gift"), rs.getLong("n")));
    }

    private List<GradeRow> grades() {
        return jdbc.query("""
                select g.id, g.label_ar, g.active and exists (
                           select 1 from course c join lecture l on l.course_id = c.id
                           where c.grade_id = g.id and c.status = 'active' and c.type = 'online'
                             and l.status = 'active' and l.price > 0) as sells
                from grade g order by g.sort_order, g.label_ar
                """, (rs, i) -> new GradeRow(rs.getObject("id", UUID.class), rs.getString("label_ar"), rs.getBoolean("sells")));
    }

    static long count(List<CodeCount> codes, Predicate<CodeCount> which) {
        return codes.stream().filter(which).mapToLong(CodeCount::n).sum();
    }

    private static long inGrade(List<CodeCount> codes, GradeRow g, String status) {
        return count(codes, c -> c.forSale() && g.id().equals(c.gradeId()) && status.equals(c.status()));
    }

    static List<GradeCodes> codesByGrade(List<CodeCount> codes, List<GradeRow> grades) {
        return grades.stream()
                .map(g -> new GradeCodes(g.label(), inGrade(codes, g, "unused"), inGrade(codes, g, "used")))
                .filter(g -> g.unused() + g.used() > 0)
                .toList();
    }

    /** Grades students can buy in with almost no codes left to give them. */
    static List<Ref> lowCodes(List<CodeCount> codes, List<GradeRow> grades) {
        return grades.stream().filter(GradeRow::sells)
                .filter(g -> inGrade(codes, g, "unused") < LOW_CODE_STOCK)
                .map(g -> new Ref(g.id().toString(), null, null, g.label(), String.valueOf(inGrade(codes, g, "unused"))))
                .toList();
    }

    static List<NamedCount> codesByStatus(List<CodeCount> codes) {
        return Stream.of(new NamedCount("unused", "متاح", 0), new NamedCount("used", "مستخدم", 0), new NamedCount("void", "ملغى", 0))
                .map(s -> new NamedCount(s.key(), s.label(), count(codes, c -> s.key().equals(c.status()))))
                .filter(s -> s.value() > 0)
                .toList();
    }

    private List<NamedCount> enrollmentsBySource() {
        return jdbc.query("""
                select x.source, count(*) as n
                from (select %s as source
                      from enrollment e join lecture l on l.id = e.lecture_id join course c on c.id = l.course_id
                      where e.status = 'active' and e.user_id%s) x
                group by x.source
                order by array_position(array['voucher', 'offer', 'manual', 'free'], x.source::text)
                """.formatted(ORIGIN, BY_STUDENT), (rs, i) -> {
            String s = rs.getString("source");
            String label = switch (s) {
                case "voucher" -> "بكود";
                case "offer" -> "بعرض";
                case "manual" -> "من الإدارة";
                case "free" -> "مجانًا";
                default -> s;
            };
            return new NamedCount(s, label, rs.getLong("n"));
        });
    }

    /* ───────────── latest happenings & today ───────────── */

    /**
     * One line per thing a student did. An offer is one act however many
     * lectures it opens, and what is added to it later is no act of its buyers.
     */
    private List<Event> recent(boolean people) {
        return jdbc.query("""
                select x.type, x.at, %1$s as who, x.what, x.detail
                from (
                  (select 'signup' as type, u.created_at as at, u.id as user_id, g.label_ar as what, null as detail
                   from app_user u left join grade g on g.id = u.grade_id
                   where %2$s order by u.created_at desc limit 10)
                  union all
                  (select 'enroll', e.created_at, e.user_id, l.name, %4$s
                   from enrollment e join lecture l on l.id = e.lecture_id join course c on c.id = l.course_id
                   where e.source <> 'offer' and e.user_id%3$s order by e.created_at desc limit 10)
                  union all
                  (select 'enroll', v.redeemed_at, v.redeemed_by, o.name, 'offer'
                   from voucher v join offer o on o.id = v.offer_id
                   where v.offer_id is not null and v.redeemed_at is not null and v.redeemed_by%3$s
                   order by v.redeemed_at desc limit 10)
                  union all
                  (select 'exam', a.submitted_at, a.user_id, ex.name, round(a.score_pct)::text
                   from quiz_attempt a join exam ex on ex.lecture_item_id = a.exam_item_id
                   where a.submitted_at is not null and a.user_id%3$s order by a.submitted_at desc limit 10)
                  union all
                  (select 'question', q.created_at, q.student_id, coalesce(v.title, 'فيديو'), null
                   from video_comment q left join video v on v.lecture_item_id = q.video_item_id
                   where not q.from_staff and q.student_id%3$s order by q.created_at desc limit 10)
                ) x join app_user u on u.id = x.user_id
                order by x.at desc limit 10
                """.formatted(people ? NAME : "'طالب'", IS_STUDENT, BY_STUDENT, ORIGIN), (rs, i) -> new Event(rs.getString("type"),
                rs.getTimestamp("at").toInstant(), rs.getString("who"), rs.getString("what"), rs.getString("detail")));
    }

    private List<Birthday> birthdays(LocalDate today) {
        List<String> days = new ArrayList<>(List.of(String.format("%02d-%02d", today.getMonthValue(), today.getDayOfMonth())));
        // Feb 29 birthdays are celebrated on Feb 28 in other years.
        if (today.getMonthValue() == 2 && today.getDayOfMonth() == 28 && !today.isLeapYear()) days.add("02-29");
        List<Birthday> out = new ArrayList<>();
        jdbc.query("""
                select %s as name, g.label_ar as grade, b.birth
                from app_user u left join grade g on g.id = u.grade_id
                cross join lateral (select %s as birth) b
                where u.status = 'active' and %s
                  and b.birth ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and substr(b.birth, 6, 5) in (:days)
                order by name
                """.formatted(NAME, BIRTH_DATE, IS_STUDENT), new MapSqlParameterSource("days", days), rs -> {
            out.add(new Birthday(rs.getString("name"), rs.getString("grade"), age(rs.getString("birth"), today)));
        });
        return out;
    }

    /** The age they turn, or null for a year that can't be right (this year typed by mistake), as on the gift box. */
    static Integer age(String birth, LocalDate today) {
        try {
            int age = today.getYear() - LocalDate.parse(birth).getYear();
            return age >= 5 && age <= 30 ? age : null;
        } catch (DateTimeParseException e) {
            return null; // not a real date: still a birthday by month and day
        }
    }

    private static Double dbl(ResultSet rs, String col) throws SQLException {
        double d = rs.getDouble(col);
        return rs.wasNull() ? null : Math.round(d * 10) / 10.0;
    }
}
