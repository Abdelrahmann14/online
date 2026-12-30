import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Clock, MapPin } from "@/components/icons";
import { cairoNow, DAY_MINUTES, DAYS, formatHour, formatMinute } from "@/lib/schedule";
import { appear, draw, gsap, MOTION_OK, PenMark, penTimeline, useGSAP, Words, write } from "../motion";
import { useCenters, type Center, type CenterTime } from "./centersApi";
import { WRAP } from "./shared";

/* The teacher's week, read like a line of Arabic: a line a day, the hours running
   from the right to the left, and every lesson where and as long as it really
   is. The two stages are two purples; gold is kept for the pen: today's name
   circled, the time now, and the lesson that comes next. Where the hours do not
   fit (phones), a day's lessons stand under each other beside its name. */

type Lesson = CenterTime & { center: Center };
/** A lesson on one of its days. */
type Slot = { lesson: Lesson; day: number };

const slotKey = (s: Slot) => `${s.lesson.id}-${s.day}`;
/** "الصف" is the same everywhere: it only takes room. */
const shortGrade = (g: string) => g.replace(/^الصف /, "");
/** "الصف الثالث الثانوي" is in "الثانوي". */
const stageOf = (g: string) => g.slice(g.lastIndexOf(" ") + 1);

const STRONG = "bg-aubergine text-white";
const SOFT =
  "bg-purple-haze text-strong in-data-[theme=dark]:bg-[#dcb4f2] in-data-[theme=dark]:text-ink";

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
  // The highest stage takes the strong purple.
  const top = stageOf(grades[grades.length - 1]);
  const tone = (g: string) => (stageOf(g) === top ? STRONG : SOFT);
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
              className={`flex min-h-[44px] items-center justify-center gap-8 rounded-buttons border px-4 text-caption font-bold sm:px-16 sm:text-body-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 ${
                grade === g
                  ? "border-aubergine bg-aubergine text-white"
                  : "border-fog bg-pure-white text-strong hover:border-accent-line hover:bg-purple-haze hover:text-brand"
              }`}
            >
              {g && <span aria-hidden className={`size-10 shrink-0 rounded-[3px] max-sm:hidden ${grade === g ? "bg-white" : tone(g)}`} />}
              {g ? shortGrade(g) : "كل الصفوف"}
            </button>
          ))}
        </div>
      )}

      <Table all={lessons} week={week} now={now} next={next} tone={tone} />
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
      className="mx-auto mt-32 max-w-[60rem] text-balance text-center text-body font-semibold leading-relaxed text-charcoal sm:text-[19px]"
    >
      <Clock className="me-8 inline size-[20px] align-[-0.2em] text-gold-fg" aria-hidden />
      أقرب ميعاد{" "}
      <strong className="font-extrabold text-gold-fg">
        {when}
        {left > 0 && (
          <>
            {" "}
            الساعة <span className="whitespace-nowrap">{formatMinute(lesson.start)}</span>
          </>
        )}
      </strong>
      ، {lesson.grade} في {lesson.center.name}
    </p>
  );
}

/** The hours the table shows, in unbroken runs: a gap of two empty hours or more
 *  is cut out of the line, so a morning lesson does not push the evening away. */
function runsOf(lessons: Lesson[]): number[][] {
  const busy = new Set<number>();
  for (const l of lessons) for (let h = Math.floor(l.start / 60); h * 60 < l.end; h++) busy.add(h);
  const runs: number[][] = [];
  for (const h of [...busy].sort((a, b) => a - b)) {
    const run = runs[runs.length - 1];
    if (!run || h - run[run.length - 1] > 2) runs.push([h]);
    else for (let x = run[run.length - 1] + 1; x <= h; x++) run.push(x);
  }
  return runs;
}

/** The line is cut into columns of five minutes; between two runs, a wide one. */
const STEP = 5;
const PER_HOUR = 60 / STEP;
const CUT = 44;
const columns = (runs: number[][], perHour: number) =>
  runs.map((r) => `repeat(${r.length * perHour}, minmax(0, 1fr))`).join(` ${CUT}px `);

/** The grid line a minute falls on; 0 = outside the hours shown. */
function lineAt(runs: number[][], minute: number): number {
  let line = 1;
  for (const run of runs) {
    const from = minute - run[0] * 60;
    if (from >= 0 && from <= run.length * 60) return line + Math.round(from / STEP);
    line += run.length * PER_HOUR + 1;
  }
  return 0;
}

const DAY_NAME = 120;
/** How the lessons are laid out: on the line of hours with room for two columns
 *  of words, on it with one, or under each other. */
type Way = "wide" | "narrow" | "list";

/** The shortest lesson decides: its words must fit in its hours. A phone is
 *  always a list. */
function useWay(box: RefObject<HTMLElement | null>, runs: number[][], lessons: Lesson[]): Way {
  const hours = runs.reduce((n, r) => n + r.length, 0);
  const cuts = runs.length - 1;
  const shortest = Math.min(...lessons.map((l) => l.end - l.start)) / 60;
  const [way, setWay] = useState<Way>("list");
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => {
      const room = ((el.clientWidth - DAY_NAME - cuts * CUT) / hours) * shortest;
      setWay(el.clientWidth < 600 || room < 116 ? "list" : room < 216 ? "narrow" : "wide");
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [box, hours, cuts, shortest]);
  return way;
}

type TableProps = {
  /** Every lesson, whatever the filter: the hours do not move when it changes. */
  all: Lesson[];
  week: Slot[][];
  now: { day: number; minute: number };
  next: Slot;
  tone: (grade: string) => string;
};

function Table({ all, week, now, next, tone }: TableProps) {
  const root = useRef<HTMLDivElement>(null);
  const runs = useMemo(() => runsOf(all), [all]);
  const way = useWay(root, runs, all);
  const onLine = way !== "list";

  // The week is written as it is read: line after line, from the right.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const $ = (sel: string) => root.current!.querySelectorAll(sel);
        const tl = penTimeline({ trigger: root.current });
        appear(tl, $("[data-day], [data-hours]"), 0, { y: 0, stagger: 0.05 });
        write(tl, $("[data-lesson]"), 0.3, { stagger: 0.09, duration: 0.7 });
        draw(tl, $("[data-pen]"), ">-0.3", { duration: 1 });
      });
    },
    { scope: root, dependencies: [onLine], revertOnUpdate: true },
  );

  return (
    <div ref={root} className="mt-32 lg:mt-40">
      {onLine && <Hours runs={runs} />}
      <div className={onLine ? "grid gap-8" : "border-b border-carbon/15"}>
        {week.map((slots, day) => {
          const lessons = slots.map((s) => (
            <Lesson
              key={slotKey(s)}
              slot={s}
              way={way}
              look={slotKey(s) === slotKey(next) ? "bg-gold text-ink" : tone(s.lesson.grade)}
              tag={slotKey(s) !== slotKey(next) ? null : wait(s, now) ? "أقرب ميعاد" : "دلوقتي"}
              style={
                onLine
                  ? {
                      gridColumnStart: lineAt(runs, s.lesson.start),
                      gridColumnEnd: Math.max(lineAt(runs, s.lesson.end), lineAt(runs, s.lesson.start) + 1),
                    }
                  : undefined
              }
            />
          ));
          const name = <DayName day={day} today={day === now.day} />;
          return onLine ? (
            <section key={day} data-day aria-label={DAYS[day]} className="grid items-center" style={{ gridTemplateColumns: `${DAY_NAME}px minmax(0,1fr)` }}>
              {name}
              {/* The day keeps its height under a filter; only a day that is never taught is thin. */}
              <div className={`relative grid ${all.some((l) => l.days.includes(day)) ? "min-h-[92px]" : "min-h-[48px]"}`}>
                <Rail runs={runs} />
                {day === now.day && <NowMark runs={runs} minute={now.minute} />}
                {slots.length ? (
                  <ul className="relative grid grid-flow-row-dense gap-y-4" style={{ gridTemplateColumns: columns(runs, PER_HOUR) }}>
                    {lessons}
                  </ul>
                ) : (
                  <p className="relative self-center px-20 text-body-sm font-semibold text-mid-gray">مفيش مواعيد</p>
                )}
              </div>
            </section>
          ) : (
            <section key={day} data-day aria-label={DAYS[day]} className="grid grid-cols-[5.5rem_minmax(0,1fr)] border-t border-carbon/15 py-12 sm:grid-cols-[8rem_minmax(0,1fr)]">
              {name}
              {slots.length ? (
                <ul className="grid gap-8 sm:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]">{lessons}</ul>
              ) : (
                <p className="self-center text-body-sm font-semibold text-mid-gray">مفيش مواعيد</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function DayName({ day, today }: { day: number; today: boolean }) {
  return (
    <h3 className="self-center text-[17px] font-extrabold text-strong sm:text-[21px]">
      {today ? (
        <span className="ms-[0.45em] inline-block">
          <PenMark kind="circle">
            <span className="inline-block py-4">{DAYS[day]}</span>
            <span className="sr-only"> (النهارده)</span>
          </PenMark>
        </span>
      ) : (
        DAYS[day]
      )}
    </h3>
  );
}

/** The hours over the lines, each on its own mark. */
function Hours({ runs }: { runs: number[][] }) {
  return (
    <div data-hours aria-hidden className="mb-8 grid text-caption font-bold text-mid-gray" style={{ paddingInlineStart: DAY_NAME, gridTemplateColumns: columns(runs, 1) }}>
      {runs.map((run, i) =>
        run.map((h, j) => (
          <span key={h} className="relative h-20" style={{ gridColumnStart: j ? undefined : place(runs, i) }}>
            <span className="absolute start-0 translate-x-1/2 whitespace-nowrap">{formatHour(h)}</span>
            {j === run.length - 1 && <span className="absolute end-0 -translate-x-1/2 whitespace-nowrap">{formatHour(h + 1)}</span>}
          </span>
        )),
      )}
    </div>
  );
}

/** The column a run starts at, a column an hour and one for each cut. */
const place = (runs: number[][], run: number) => runs.slice(0, run).reduce((n, r) => n + r.length + 1, 1);

/** What a day's lessons stand on: a band with a mark at every hour. */
function Rail({ runs }: { runs: number[][] }) {
  return (
    <div aria-hidden className="absolute inset-0 grid" style={{ gridTemplateColumns: columns(runs, 1) }}>
      {runs.map((run, i) => (
        <span
          key={run[0]}
          className="grid grid-flow-col auto-cols-fr rounded-[16px] bg-pure-white"
          style={{ gridColumn: `${place(runs, i)} / span ${run.length}` }}
        >
          {run.map((h, j) => (
            <span key={h} className={j ? "border-s border-fog" : ""} />
          ))}
        </span>
      ))}
    </div>
  );
}

/** The time now on today's line; a lesson that is on covers it and says so itself. */
function NowMark({ runs, minute }: { runs: number[][]; minute: number }) {
  const line = lineAt(runs, minute);
  return line ? (
    <div aria-hidden className="absolute inset-0 grid" style={{ gridTemplateColumns: columns(runs, PER_HOUR) }}>
      <span className="relative w-0" style={{ gridColumnStart: line }}>
        <span className="absolute inset-y-6 -start-[1px] w-[2px] rounded-full bg-gold" />
        <span className="absolute -start-[5px] top-4 size-10 rounded-full bg-gold" />
      </span>
    </div>
  ) : null;
}

/** All of it opens the place on Google Maps. */
function Lesson({ slot: { lesson: l }, way, look, tag, style }: { slot: Slot; way: Way; look: string; tag: string | null; style?: CSSProperties }) {
  return (
    <li
      data-lesson
      style={style}
      className={`relative flex rounded-[14px] px-12 py-10 [overflow-wrap:anywhere] outline-offset-2 outline-strong has-[:focus-visible]:outline-2 ${look} ${
        way === "narrow" ? "flex-col justify-center" : "items-center gap-16"
      } ${way !== "list" ? "mx-[2px]" : tag ? "mt-8 pt-16" : ""}`}
    >
      <p className={`shrink-0 font-extrabold leading-tight ${way === "narrow" ? "" : "min-w-[4.75rem]"}`}>
        <span className="block whitespace-nowrap text-[20px]">{formatMinute(l.start)}</span>
        <span className="mt-4 block whitespace-nowrap text-caption font-semibold opacity-85">حتى {formatMinute(l.end)}</span>
      </p>
      <div className={`min-w-0 ${way === "narrow" ? "mt-8" : "flex-1"}`}>
        <p className="text-[15px] font-bold leading-snug">{shortGrade(l.grade)}</p>
        {l.note && <p className="mt-[2px] text-caption font-semibold opacity-85">{l.note}</p>}
        <a
          href={l.center.map_url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`مكان ${l.center.name} على خرائط جوجل`}
          className="mt-4 inline-flex items-start gap-4 text-caption font-semibold leading-snug underline decoration-current/40 underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:decoration-current focus-visible:outline-none"
        >
          <MapPin className="mt-[1px] size-[14px] shrink-0" aria-hidden />
          {l.center.name}
        </a>
      </div>
      {tag && <span className="absolute -top-[9px] end-10 rounded-full bg-ink px-8 py-[2px] text-[12px] font-bold text-gold">{tag}</span>}
    </li>
  );
}
