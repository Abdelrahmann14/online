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

    private static final String IS_STUDENT = """
            (exists (select 1 from user_role ur join role r on r.id = ur.role_id
                     where ur.user_id = u.id and r.name = 'STUDENT')
             and u.status in ('active', 'inactive'))""";
    private static final String NAME = """
            coalesce(nullif(trim(coalesce(u.first_name, '') || ' ' || coalesce(u.second_name, '')), ''), u.phone)""";
    private static final String BIRTH_DATE = """
            (select v.value from user_field_value v join signup_field f on f.id = v.field_id
             where v.user_id = u.id and f.type = 'date'
               and (f.field_key = 'birth_date' or f.label like '%ميلاد%')
             order by (f.field_key = 'birth_date') desc, f.sort_order limit 1)""";

    private final NamedParameterJdbcTemplate jdbc;

    public DashboardService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Dashboard load(int requestedDays) {
        int days = requestedDays <= 7 ? 7 : requestedDays <= 30 ? 30 : 90;
        LocalDate today = LocalDate.now(CAIRO);
        LocalDate from = today.minusDays(days - 1L);
        LocalDate prevFrom = from.minusDays(days);
        OffsetDateTime since = from.atStartOfDay(CAIRO).toOffsetDateTime();
        MapSqlParameterSource range = new MapSqlParameterSource("t", since);

        return new Dashboard(days, from, today,
                totals(range),
                kpis(prevFrom, days),
                attention(),
                studentsByGrade(),
                gender(),
                topLectures(range),
                topVideos(range),
                exams(range),
                codesByGrade(),
                vouchersByStatus(),
                enrollmentsBySource(),
                topStudents(range),
                recent(),
                birthdays(today),
                upcomingResults());
    }

    /* ───────────── totals ───────────── */

    private Totals totals(MapSqlParameterSource range) {
        return jdbc.queryForObject("""
                select
                  (select count(*) from app_user u where u.status = 'active' and %1$s) as students,
                  (select count(*) from app_user u where u.created_at >= :t and %1$s) as students_new,
                  (select count(distinct x.user_id) from (
                      select user_id from video_view where viewed_at >= :t
                      union select user_id from quiz_attempt where submitted_at >= :t
                      union select user_id from enrollment where created_at >= :t) x
                    join app_user u on u.id = x.user_id where %1$s) as students_active,
                  (select count(*) from app_user u where u.status = 'active' and not %1$s) as staff,
                  (select count(*) from grade where active) as grades,
                  (select count(*) from course where status = 'active' and type = 'online') as courses_online,
                  (select count(*) from course where status = 'active' and type = 'center') as courses_center,
                  (select count(*) from course where status <> 'active') as courses_hidden,
                  (select count(*) from lecture where status = 'active') as lectures_active,
                  (select count(*) from lecture where status <> 'active') as lectures_hidden,
                  (select count(*) from video) as videos,
                  (select coalesce(sum(duration_seconds), 0) from video) as video_seconds,
                  (select count(*) from exam) as exams,
                  (select count(*) from question) as questions,
                  (select count(*) from material) as materials,
                  (select count(*) from offer where status = 'active') as offers_active,
                  (select count(*) from voucher) as vouchers_total,
                  (select count(*) from voucher where status = 'used') as vouchers_used,
                  (select count(*) from voucher where status = 'unused') as vouchers_unused,
                  (select count(*) from enrollment where status = 'active') as enrollments_active
                """.formatted(IS_STUDENT), range, (rs, i) -> new Totals(
                rs.getLong("students"), rs.getLong("students_new"), rs.getLong("students_active"),
                rs.getLong("staff"), rs.getLong("grades"), rs.getLong("courses_online"),
                rs.getLong("courses_center"), rs.getLong("courses_hidden"), rs.getLong("lectures_active"),
                rs.getLong("lectures_hidden"), rs.getLong("videos"), rs.getLong("video_seconds"),
                rs.getLong("exams"), rs.getLong("questions"), rs.getLong("materials"),
                rs.getLong("offers_active"), rs.getLong("vouchers_total"), rs.getLong("vouchers_used"),
                rs.getLong("vouchers_unused"), rs.getLong("enrollments_active")));
    }

    /* ───────────── KPIs: range total, previous range, daily series ───────────── */

    private List<Kpi> kpis(LocalDate prevFrom, int days) {
        return List.of(
                kpi("signups", """
                        select u.created_at as ts, 1 as v from app_user u where %s""".formatted(IS_STUDENT), prevFrom, days),
                kpi("enrollments", """
                        select e.created_at as ts, 1 as v from enrollment e
                        join app_user u on u.id = e.user_id where %s""".formatted(IS_STUDENT), prevFrom, days),
                // Lecture price of what codes and offers opened (manual grants are free).
                kpi("value", """
                        select e.created_at as ts, l.price as v from enrollment e
                        join lecture l on l.id = e.lecture_id join app_user u on u.id = e.user_id
                        where e.source in ('voucher', 'offer') and %s""".formatted(IS_STUDENT), prevFrom, days),
                kpi("codes_used", """
                        select x.redeemed_at as ts, 1 as v from voucher x
                        join app_user u on u.id = x.redeemed_by where %s""".formatted(IS_STUDENT), prevFrom, days),
                kpi("views", """
                        select x.viewed_at as ts, 1 as v from video_view x
                        join app_user u on u.id = x.user_id where %s""".formatted(IS_STUDENT), prevFrom, days),
                kpi("attempts", """
                        select x.submitted_at as ts, 1 as v from quiz_attempt x
                        join app_user u on u.id = x.user_id where x.submitted_at is not null and %s""".formatted(IS_STUDENT), prevFrom, days),
                kpi("questions", """
                        select x.created_at as ts, 1 as v from video_comment x
                        join app_user u on u.id = x.student_id where not x.from_staff and %s""".formatted(IS_STUDENT), prevFrom, days));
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

    private List<Attention> attention() {
        List<Attention> out = new ArrayList<>();

        jdbc.query("""
                select count(*) as n, count(distinct student_id) as students
                from video_comment where not from_staff and staff_read_at is null
                """, new MapSqlParameterSource(), rs -> {
            long n = rs.getLong("n");
            if (n > 0) out.add(new Attention("unanswered", n,
                    List.of(new Ref(null, null, null, null, String.valueOf(rs.getLong("students"))))));
        });

        List<Ref> emptyLectures = jdbc.query("""
                select l.id, l.course_id, l.name, c.name as course
                from lecture l join course c on c.id = l.course_id
                where l.status = 'active' and c.status = 'active'
                  and not exists (select 1 from lecture_item li where li.lecture_id = l.id)
                order by l.created_at desc
                """, (rs, i) -> new Ref(rs.getString("id"), rs.getString("course_id"), rs.getString("id"),
                rs.getString("name"), rs.getString("course")));
        if (!emptyLectures.isEmpty()) out.add(new Attention("empty_lectures", emptyLectures.size(), first(emptyLectures)));

        List<Ref> emptyExams = jdbc.query("""
                select e.lecture_item_id as id, l.id as lecture_id, l.course_id, e.name, l.name as lecture
                from exam e
                join lecture_item li on li.id = e.lecture_item_id
                join lecture l on l.id = li.lecture_id
                join course c on c.id = l.course_id
                where l.status = 'active' and c.status = 'active'
                  and not exists (select 1 from question q where q.exam_item_id = e.lecture_item_id)
                order by e.created_at desc
                """, (rs, i) -> new Ref(rs.getString("id"), rs.getString("course_id"), rs.getString("lecture_id"),
                rs.getString("name"), rs.getString("lecture")));
        if (!emptyExams.isEmpty()) out.add(new Attention("exams_no_questions", emptyExams.size(), first(emptyExams)));

        List<Ref> emptyCourses = jdbc.query("""
                select c.id, c.name, g.label_ar as grade
                from course c left join grade g on g.id = c.grade_id
                where c.status = 'active'
                  and not exists (select 1 from lecture l where l.course_id = c.id and l.status = 'active')
                order by c.created_at desc
                """, (rs, i) -> new Ref(rs.getString("id"), rs.getString("id"), null,
                rs.getString("name"), rs.getString("grade")));
        if (!emptyCourses.isEmpty()) out.add(new Attention("empty_courses", emptyCourses.size(), first(emptyCourses)));

        // Grades students can actually buy in (an active online course with a paid lecture).
        List<Ref> lowCodes = jdbc.query("""
                select g.id, g.label_ar,
                       (select count(*) from voucher v
                        where v.grade_id = g.id and v.target_type = 'grade' and v.status = 'unused') as unused
                from grade g
                where g.active and exists (
                    select 1 from course c join lecture l on l.course_id = c.id
                    where c.grade_id = g.id and c.status = 'active' and c.type = 'online'
                      and l.status = 'active' and l.price > 0)
                order by g.sort_order
                """, (rs, i) -> rs.getLong("unused") < LOW_CODE_STOCK
                ? new Ref(rs.getString("id"), null, null, rs.getString("label_ar"), String.valueOf(rs.getLong("unused")))
                : null);
        lowCodes.removeIf(r -> r == null);
        if (!lowCodes.isEmpty()) out.add(new Attention("low_codes", lowCodes.size(), first(lowCodes)));
        return out;
    }

    private static <T> List<T> first(List<T> all) {
        return all.size() <= 4 ? all : all.subList(0, 4);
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
                )
                select u.id, %s as name, g.label_ar as grade,
                       sum(a.views) as views, sum(a.comps) as comps, sum(a.atts) as atts, avg(a.score) as score
                from act a join app_user u on u.id = a.user_id left join grade g on g.id = u.grade_id
                where %s
                group by u.id, u.first_name, u.second_name, u.phone, g.label_ar
                order by sum(a.views) + 3 * sum(a.comps) + 5 * sum(a.atts) desc
                limit 5
                """.formatted(NAME, IS_STUDENT), range, (rs, i) -> new StudentStat(rs.getString("id"), rs.getString("name"),
                rs.getString("grade"), rs.getLong("views"), rs.getLong("comps"), rs.getLong("atts"), dbl(rs, "score")));
    }

    /* ───────────── content ───────────── */

    private List<LectureStat> topLectures(MapSqlParameterSource range) {
        return jdbc.query("""
                select l.id, l.course_id, l.name, c.name as course, count(*) as opened,
                       coalesce(sum(case when e.source in ('voucher', 'offer') then l.price else 0 end), 0) as value
                from enrollment e join lecture l on l.id = e.lecture_id join course c on c.id = l.course_id
                join app_user u on u.id = e.user_id
                where e.created_at >= :t and e.status = 'active' and %s
                group by l.id, l.course_id, l.name, c.name
                order by opened desc, l.name
                limit 5
                """.formatted(IS_STUDENT), range, (rs, i) -> new LectureStat(rs.getString("id"), rs.getString("course_id"), rs.getString("name"),
                rs.getString("course"), rs.getLong("opened"), rs.getDouble("value")));
    }

    private List<VideoStat> topVideos(MapSqlParameterSource range) {
        return jdbc.query("""
                select li.id, li.lecture_id, l.course_id, coalesce(v.title, 'فيديو') as title, l.name as lecture,
                       count(vv.id) as views, count(distinct vv.user_id) as viewers,
                       (select count(*) from video_completion vc join app_user u on u.id = vc.user_id
                        where vc.video_item_id = li.id and vc.completed_at >= :t and %1$s) as completions
                from video_view vv
                join lecture_item li on li.id = vv.video_item_id
                left join video v on v.lecture_item_id = li.id
                join lecture l on l.id = li.lecture_id
                join app_user u on u.id = vv.user_id
                where vv.viewed_at >= :t and %1$s
                group by li.id, li.lecture_id, l.course_id, v.title, l.name
                order by views desc, title
                limit 5
                """.formatted(IS_STUDENT), range, (rs, i) -> new VideoStat(rs.getString("id"), rs.getString("lecture_id"), rs.getString("course_id"),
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
                join app_user u on u.id = a.user_id
                where a.submitted_at >= :t and %s
                group by e.lecture_item_id, l.id, l.course_id, e.name, l.name
                order by avg(a.score_pct) asc nulls last, count(*) desc
                limit 5
                """.formatted(IS_STUDENT), range, (rs, i) -> new ExamStat(rs.getString("id"), rs.getString("lecture_id"), rs.getString("course_id"),
                rs.getString("name"), rs.getString("lecture"), rs.getLong("attempts"), dbl(rs, "avg_score"), dbl(rs, "pass_rate")));
        return jdbc.queryForObject("""
                select count(*) as attempts, avg(a.score_pct) as avg_score,
                       avg(case when a.passed then 100.0 else 0 end) as pass_rate
                from quiz_attempt a join app_user u on u.id = a.user_id
                where a.submitted_at >= :t and %s
                """.formatted(IS_STUDENT), range, (rs, i) -> new ExamSummary(rs.getLong("attempts"), dbl(rs, "avg_score"), dbl(rs, "pass_rate"), hardest));
    }

    private List<UpcomingResult> upcomingResults() {
        return jdbc.query("""
                select e.name, l.name as lecture, e.result_at
                from exam e join lecture_item li on li.id = e.lecture_item_id join lecture l on l.id = li.lecture_id
                where e.result_mode = 'at_time' and e.result_at > now()
                order by e.result_at
                limit 5
                """, (rs, i) -> new UpcomingResult(rs.getString("name"), rs.getString("lecture"),
                rs.getTimestamp("result_at").toInstant()));
    }

    /* ───────────── codes & sales ───────────── */

    private List<GradeCodes> codesByGrade() {
        return jdbc.query("""
                select g.label_ar,
                       count(*) filter (where v.status = 'unused') as unused,
                       count(*) filter (where v.status = 'used') as used
                from voucher v join grade g on g.id = v.grade_id
                where v.target_type = 'grade'
                group by g.id, g.label_ar, g.sort_order
                order by g.sort_order
                """, (rs, i) -> new GradeCodes(rs.getString("label_ar"), rs.getLong("unused"), rs.getLong("used")));
    }

    private List<NamedCount> vouchersByStatus() {
        return jdbc.query("""
                select status, count(*) as n from voucher group by status
                order by array_position(array['unused', 'used', 'void']::varchar[], status::varchar)
                """, (rs, i) -> {
            String s = rs.getString("status");
            String label = switch (s) {
                case "unused" -> "متاح";
                case "used" -> "مستخدم";
                case "void" -> "ملغى";
                default -> s;
            };
            return new NamedCount(s, label, rs.getLong("n"));
        });
    }

    private List<NamedCount> enrollmentsBySource() {
        return jdbc.query("""
                select source, count(*) as n from enrollment where status = 'active' group by source order by n desc
                """, (rs, i) -> {
            String s = rs.getString("source");
            String label = switch (s) {
                case "voucher" -> "بكود";
                case "offer" -> "بعرض";
                case "manual" -> "من الإدارة";
                default -> s;
            };
            return new NamedCount(s, label, rs.getLong("n"));
        });
    }

    /* ───────────── latest happenings & today ───────────── */

    private List<Event> recent() {
        return jdbc.query("""
                select * from (
                  (select 'signup' as type, u.created_at as at, %1$s as who, g.label_ar as what, null as detail
                   from app_user u left join grade g on g.id = u.grade_id
                   where %2$s order by u.created_at desc limit 10)
                  union all
                  (select 'enroll', e.created_at, %1$s, l.name, e.source
                   from enrollment e join app_user u on u.id = e.user_id join lecture l on l.id = e.lecture_id
                   where %2$s order by e.created_at desc limit 10)
                  union all
                  (select 'exam', a.submitted_at, %1$s, ex.name, round(a.score_pct)::text
                   from quiz_attempt a join app_user u on u.id = a.user_id join exam ex on ex.lecture_item_id = a.exam_item_id
                   where a.submitted_at is not null and %2$s order by a.submitted_at desc limit 10)
                  union all
                  (select 'question', c.created_at, %1$s, coalesce(v.title, 'فيديو'), null
                   from video_comment c join app_user u on u.id = c.student_id
                   left join video v on v.lecture_item_id = c.video_item_id
                   where not c.from_staff and %2$s order by c.created_at desc limit 10)
                ) x order by at desc limit 10
                """.formatted(NAME, IS_STUDENT), (rs, i) -> new Event(rs.getString("type"),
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
            Integer age = null;
            try {
                age = today.getYear() - LocalDate.parse(rs.getString("birth")).getYear();
            } catch (DateTimeParseException ignored) {
                // Not a real date: still a birthday by month/day, age unknown.
            }
            out.add(new Birthday(rs.getString("name"), rs.getString("grade"), age));
        });
        return out;
    }

    private static Double dbl(ResultSet rs, String col) throws SQLException {
        double d = rs.getDouble(col);
        return rs.wasNull() ? null : Math.round(d * 10) / 10.0;
    }
}
