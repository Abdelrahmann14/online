import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Clock, MapPin } from "@/components/icons";
import { cairoNow, DAY_MINUTES, DAYS, formatMinute } from "@/lib/schedule";
import { appear, draw, gsap, MOTION_OK, PenMark, penTimeline, useGSAP, Words, write } from "../motion";
import { useCenters, type Center, type CenterTime } from "./centersApi";
import { WRAP } from "./shared";

/* The teacher's week as a timetable: a column a day from Saturday, today's name
   circled with the gold pen, and the next lesson to come in gold, both in the
   line over the table and in its place in it. Phones show one day at a time. */

type Lesson = CenterTime & { center: Center };
/** A lesson on one of its days. */
type Slot = { lesson: Lesson; day: number };

const slotKey = (s: Slot) => `${s.lesson.id}-${s.day}`;
/** "الصف" is the same everywhere: the column is narrow. */
const shortGrade = (g: string) => g.replace(/^الصف /, "");

/** Nothing in the schedule (or the server is away): no section. */
export function Schedule() {
  const centers = useCenters().data;
  const lessons = useMemo(
    () => (centers ?? []).flatMap((center) => center.times.map((t) => ({ ...t, center }))),
    [centers],
  );
  return lessons.length ? <Week lessons={lessons} /> : null;
}

/** Cairo's day and time, kept up while the page is open. */
function useNow() {
  const [now, setNow] = useState(() => cairoNow());
  useEffect(() => {
    const t = window.setInterval(() => {
      setNow((was) => {
        const is = cairoNow();
        return is.day === was.day && is.minute === was.minute ? was : is;
      });
    }, 10_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/** Minutes until a slot starts; 0 = it is on now. */
function wait({ lesson, day }: Slot, now: { day: number; minute: number }): number {
  const at = ((day - now.day + 7) % 7) * DAY_MINUTES + lesson.start - now.minute;
  if (at >= 0) return at;
  return day === now.day && now.minute < lesson.end ? 0 : at + 7 * DAY_MINUTES;
}

function Week({ lessons }: { lessons: Lesson[] }) {
  const root = useRef<HTMLElement>(null);
  const now = useNow();
  const [grade, setGrade] = useState<string | null>(null);

  const grades = useMemo(
    () => [...new Map([...lessons].sort((a, b) => a.grade_order - b.grade_order).map((l) => [l.grade, l])).keys()],
    [lessons],
  );
  const shown = grade && grades.includes(grade) ? lessons.filter((l) => l.grade === grade) : lessons;
  const week: Slot[][] = DAYS.map((_, day) =>
    shown
      .filter((l) => l.days.includes(day))
      .sort((a, b) => a.start - b.start || a.grade_order - b.grade_order)
      .map((lesson) => ({ lesson, day })),
  );
  const next = week.flat().reduce((a, b) => (wait(b, now) < wait(a, now) ? b : a));

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const $ = (sel: string) => root.current!.querySelectorAll(sel);
        const tl = penTimeline({ trigger: $("h2")[0] });
        write(tl, $("h2 [data-word]"), 0);
        draw(tl, $("h2 [data-pen]"), ">-0.1");
        appear(tl, $("[data-next], [data-grades]"), "<0.1", { stagger: 0.1 });
        const table = penTimeline({ trigger: $("[data-table]")[0] });
        appear(table, $("[data-table]"), 0, { y: 0 });
        draw(table, $("[data-table] [data-pen]"), 0.6, { duration: 1 });
      });
    },
    { scope: root },
  );

  return (
    <section id="schedule" ref={root} aria-label="المواعيد" className={`${WRAP} scroll-mt-[40px] px-16 pt-[7rem] sm:px-24`}>
      <h2 className="text-center text-subheading font-extrabold text-strong sm:text-heading">
        <Words text="مواعيد" />{" "}
        <PenMark kind="underline">
          <Words text="المستر" className="text-brand" />
        </PenMark>
      </h2>

      <NextLine slot={next} now={now} />

      {grades.length > 1 && (
        <div data-grades role="group" aria-label="مواعيد صف معيّن" className="mt-24 grid grid-cols-3 gap-8 sm:flex sm:flex-wrap sm:justify-center">
          {[null, ...grades].map((g) => (
            <button
              key={g ?? "all"}
              type="button"
              aria-pressed={grade === g}
              onClick={() => setGrade(g)}
              className={`min-h-[44px] rounded-buttons border px-8 text-caption font-bold sm:px-16 sm:text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 ${
                grade === g
                  ? "border-aubergine bg-aubergine text-white"
                  : "border-fog bg-pure-white text-strong hover:border-accent-line hover:bg-purple-haze hover:text-brand"
              }`}
            >
              {g ? shortGrade(g) : "كل الصفوف"}
            </button>
          ))}
        </div>
      )}

      <div data-table className="mt-24">
        <Table week={week} today={now.day} next={next} />
        <OneDay week={week} today={now.day} next={next} />
      </div>
    </section>
  );
}

/** The lesson that comes first from this moment on. */
function NextLine({ slot, now }: { slot: Slot; now: { day: number; minute: number } }) {
  const { lesson, day } = slot;
  const left = wait(slot, now);
  const away = Math.floor((left + now.minute) / DAY_MINUTES);
  const when = left === 0 ? "دلوقتي" : away === 0 ? "النهارده" : away === 1 ? "بكرة" : `يوم ${DAYS[day]}`;
  return (
    <p
      data-next
      className="mx-auto mt-32 max-w-[44rem] text-balance text-center text-body font-semibold leading-relaxed text-charcoal sm:text-[19px]"
    >
      <Clock className="me-8 inline size-[20px] align-[-0.2em] text-gold-fg" aria-hidden />
      أقرب ميعاد{" "}
      <strong className="font-extrabold text-gold-fg">
        {when}
        {left > 0 && <> الساعة {formatMinute(lesson.start)}</>}
      </strong>
      ، {lesson.grade} في {lesson.center.name}
    </p>
  );
}

/** Laptops up: the whole week. */
function Table({ week, today, next }: { week: Slot[][]; today: number; next: Slot }) {
  return (
    <div className="hidden overflow-hidden rounded-[24px] border border-fog bg-pure-white lg:grid lg:grid-cols-7">
      {week.map((slots, day) => (
        <section key={day} aria-label={DAYS[day]} className={`flex flex-col ${day ? "border-s border-fog" : ""}`}>
          <h3 className="flex h-[72px] items-center justify-center bg-aubergine text-body font-extrabold text-white xl:text-[18px]">
            {day === today ? (
              <PenMark kind="circle">
                <span className="inline-block px-8 py-4">{DAYS[day]}</span>
                <span className="sr-only"> (النهارده)</span>
              </PenMark>
            ) : (
              DAYS[day]
            )}
          </h3>
          {slots.length ? (
            <ul className={`flex min-h-[15rem] flex-1 flex-col gap-8 p-8 ${day === today ? "bg-gold/10" : ""}`}>
              {slots.map((s) => (
                <Lesson key={slotKey(s)} slot={s} next={slotKey(s) === slotKey(next)} />
              ))}
            </ul>
          ) : (
            <Free />
          )}
        </section>
      ))}
    </div>
  );
}

/** A day without lessons: crossed out lightly, like a holiday on a calendar. */
function Free() {
  return (
    <div className="min-h-[15rem] flex-1 bg-[repeating-linear-gradient(-45deg,transparent_0_10px,var(--color-fog)_10px_11px)] opacity-60">
      <span className="sr-only">لا توجد مواعيد</span>
    </div>
  );
}

function Lesson({ slot: { lesson: l }, next, wide = false }: { slot: Slot; next: boolean; wide?: boolean }) {
  return (
    <li
      className={`rounded-[14px] px-12 py-12 ${wide ? "flex items-center gap-16 px-16" : ""} ${
        next ? "bg-gold text-ink" : "bg-[color-mix(in_srgb,var(--color-aubergine)_16%,var(--color-pure-white))] text-strong"
      }`}
    >
      <p className={`shrink-0 font-extrabold leading-tight ${wide ? "w-[5.75rem]" : ""}`}>
        <span className="block whitespace-nowrap text-[21px]">{formatMinute(l.start)}</span>
        <span className="mt-4 block whitespace-nowrap text-caption font-semibold opacity-80">حتى {formatMinute(l.end)}</span>
      </p>
      <div className={`min-w-0 [overflow-wrap:anywhere] ${wide ? "flex-1" : "mt-12"}`}>
        <p className="text-body-sm font-bold leading-snug">{shortGrade(l.grade)}</p>
        {l.note && <p className="mt-4 text-caption font-semibold opacity-80">{l.note}</p>}
        <a
          href={l.center.map_url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`مكان ${l.center.name} على خرائط جوجل`}
          className="mt-6 inline-flex items-start gap-4 rounded-tags py-4 text-caption font-semibold leading-snug underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
        >
          <MapPin className="mt-[1px] size-[14px] shrink-0" aria-hidden />
          {l.center.name}
        </a>
      </div>
    </li>
  );
}

/** Phones and tablets: the days in a row, and the lessons of one of them. Opens
 *  on the day of the next lesson. */
function OneDay({ week, today, next }: { week: Slot[][]; today: number; next: Slot }) {
  const [picked, setPicked] = useState<number | null>(null);
  const day = picked != null && week[picked].length ? picked : next.day;
  const list = useRef<HTMLDivElement>(null);

  // RTL: the left arrow goes to the next day that has lessons.
  const onKeyDown = (e: KeyboardEvent) => {
    const by = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    let to = day;
    do to = (to + by + 7) % 7;
    while (!week[to].length);
    setPicked(to);
    list.current?.querySelectorAll("button")[to]?.focus();
  };

  return (
    <div className="lg:hidden">
      <div ref={list} role="tablist" aria-label="أيام الأسبوع" onKeyDown={onKeyDown} className="grid grid-cols-7 gap-4 sm:gap-8">
        {week.map((slots, d) => (
          <button
            key={d}
            type="button"
            role="tab"
            id={`schedule-day-${d}`}
            aria-controls="schedule-day"
            aria-selected={d === day}
            aria-label={`${DAYS[d]}${d === today ? " (النهارده)" : ""}`}
            tabIndex={d === day ? 0 : -1}
            disabled={!slots.length}
            onClick={() => setPicked(d)}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-6 rounded-[14px] border text-[12px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 sm:text-body-sm ${
              d === day
                ? "border-aubergine bg-aubergine text-white"
                : slots.length
                  ? `bg-pure-white text-strong ${d === today ? "border-gold" : "border-fog"}`
                  : `text-mid-gray ${d === today ? "border-gold" : "border-transparent"}`
            }`}
          >
            {DAYS[d].replace(/^ال/, "")}
            <span
              aria-hidden
              className={`size-[6px] rounded-full ${slots.length ? (d === next.day ? "bg-gold" : d === day ? "bg-white" : "bg-brand") : ""}`}
            />
          </button>
        ))}
      </div>
      <ul
        id="schedule-day"
        role="tabpanel"
        aria-labelledby={`schedule-day-${day}`}
        className="mt-12 flex flex-col gap-8"
      >
        {week[day].map((s) => (
          <Lesson key={slotKey(s)} slot={s} next={slotKey(s) === slotKey(next)} wide />
        ))}
      </ul>
    </div>
  );
}
