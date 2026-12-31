import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { ChevronLeft, Clock, FileQuestion, Layers, MonitorPlay } from "@/components/icons";
import { EmptyState, TabPanel } from "@/components/ui";
import { site } from "@/config/site";
import { formatExams, formatHours, formatVideos } from "@/lib/format";
import { courseImageUrl } from "@/modules/student/catalog";
import { CourseCover } from "@/modules/student/CourseCard";
import { PenMark, Words } from "../motion";
import { usePublicOverview, type LatestLecture } from "./overview";
import { WRAP } from "./shared";

/** The newest lectures, one button per grade. A visitor who opens one signs in
 *  first and lands on it in its course. */
export function Latest() {
  const q = usePublicOverview();
  const uid = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const grades = q.data?.grades ?? [];
  const tabs = grades.map((g) => ({ id: g.label }));
  // Starts on the first grade that has something to show.
  const active = grades.find((g) => g.label === picked) ?? grades.find((g) => g.latest.length > 0);
  const index = grades.findIndex((g) => g === active);

  // Nothing published yet (or the server is away): no empty section.
  if (!q.isPending && !active) return null;

  // RTL: the left arrow goes to the next button.
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + grades.length) % grades.length;
    setPicked(grades[next].label);
    list.current?.querySelectorAll("button")[next]?.focus();
  };

  return (
    <section id="latest" className={`scroll-mt-[40px] ${WRAP} px-16 pt-[6rem] sm:px-24`}>
      <div data-heading className="text-center">
        <h2 className="text-heading-sm font-extrabold text-strong sm:text-heading">
          <PenMark kind="underline">
            <Words text="آخر محاضرات" className="text-brand" />
          </PenMark>{" "}
          <Words text="نزلت" />
        </h2>
      </div>

      {!active ? (
        <Waiting />
      ) : (
        <>
          {/* Phones: three to a row, so each row is one stage. */}
          <div
            ref={list}
            role="tablist"
            aria-label="الصف الدراسي"
            onKeyDown={onKeyDown}
            className="mt-40 grid grid-cols-3 gap-8 sm:gap-12 lg:flex lg:justify-center"
          >
            {grades.map((g, i) => {
              const on = g === active;
              return (
                <button
                  key={g.label}
                  type="button"
                  role="tab"
                  id={`${uid}-tab-${i}`}
                  aria-selected={on}
                  aria-controls={`${uid}-panel`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setPicked(g.label)}
                  className={`min-h-[52px] rounded-buttons border px-4 text-caption font-semibold leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 sm:px-16 sm:text-body-sm lg:flex-1 ${
                    on
                      ? "border-aubergine bg-aubergine text-white shadow-subtle-2"
                      : "border-fog bg-pure-white text-strong hover:border-accent-line hover:bg-purple-haze hover:text-brand"
                  }`}
                >
                  {/* "الصف" is the same on every button: left to screen readers. */}
                  {g.label.startsWith("الصف ") ? (
                    <>
                      <span className="sr-only">الصف </span>
                      {g.label.slice(5)}
                    </>
                  ) : (
                    g.label
                  )}
                </button>
              );
            })}
          </div>

          <TabPanel
            tabs={tabs}
            active={active.label}
            id={`${uid}-panel`}
            labelledBy={`${uid}-tab-${index}`}
            className="mt-24"
          >
            {active.latest.length > 0 ? (
              <ul className="grid grid-cols-1 gap-12 sm:grid-cols-3 sm:gap-16 lg:gap-24">
                {active.latest.map((l) => (
                  <li key={l.id}>
                    <LatestCard lecture={l} />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-[24px] border border-fog bg-pure-white">
                <EmptyState icon={Layers} title="لا توجد محاضرات لهذا الصف بعد" />
              </div>
            )}
          </TabPanel>
        </>
      )}
    </section>
  );
}

/** The same shapes, empty, until the lectures arrive: no loader on this page
 *  (owner's choice), and nothing below moves when they do. */
function Waiting() {
  return (
    <div aria-hidden>
      <div className="mt-40 grid grid-cols-3 gap-8 sm:gap-12 lg:flex">
        {site.stages.map((s) => (
          <span key={s} className="min-h-[52px] rounded-buttons border border-fog bg-pure-white lg:flex-1" />
        ))}
      </div>
      <div className="mt-24 grid grid-cols-1 gap-12 sm:grid-cols-3 sm:gap-16 lg:gap-24">
        {[0, 1, 2].map((i) => (
          <div key={i} className="overflow-hidden rounded-[24px] border border-fog bg-pure-white">
            <div className="aspect-video bg-fog/60" />
            <div className="h-[209px] sm:h-[200px]" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The cover is the course's 16:9 video thumbnail, shown whole. The card opens
 *  the course page at this lecture: enter it there, or buy it. */
function LatestCard({ lecture: l }: { lecture: LatestLecture }) {
  const { user } = useAuth();
  const page = `/user/courses/${l.course_id}?lecture=${l.id}`;
  return (
    <Link
      to={user ? page : "/login"}
      state={user ? undefined : { open: page }}
      className="group flex h-full flex-col overflow-hidden rounded-[24px] border border-fog bg-pure-white shadow-card transition duration-300 hover:-translate-y-[3px] hover:border-accent-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50"
    >
      <CourseCover src={courseImageUrl(l.course_id, l.image_version)} name={l.course_name} className="aspect-video w-full" />
      <span className="flex flex-1 flex-col px-16 pt-16">
        <span className="line-clamp-1 text-caption font-semibold text-brand">{l.course_name}</span>
        <span className="mt-4 line-clamp-2 text-title font-extrabold leading-snug text-strong">{l.name}</span>
        <span className="mt-8 flex flex-wrap items-center gap-x-12 gap-y-4 text-caption font-semibold text-mid-gray">
          {l.video_count > 0 && (
            <span className="inline-flex items-center gap-6">
              <MonitorPlay className="size-[14px] shrink-0 text-brand" aria-hidden />
              {formatVideos(l.video_count)}
            </span>
          )}
          {l.exam_count > 0 && (
            <span className="inline-flex items-center gap-6">
              <FileQuestion className="size-[14px] shrink-0 text-brand" aria-hidden />
              {formatExams(l.exam_count)}
            </span>
          )}
          {l.total_seconds > 0 && (
            <span className="inline-flex items-center gap-6">
              <Clock className="size-[14px] shrink-0 text-brand" aria-hidden />
              {formatHours(l.total_seconds)}
            </span>
          )}
        </span>
        {l.description && (
          <span className="mt-12 line-clamp-2 text-body-sm leading-relaxed text-mid-gray">{l.description}</span>
        )}
      </span>
      <span className="m-12 mt-16 inline-flex min-h-[44px] items-center justify-center gap-6 rounded-buttons bg-aubergine text-body-sm font-semibold text-white transition group-hover:bg-plum-shadow">
        ادخل إلى المحاضرة
        <ChevronLeft className="size-[16px] transition group-hover:-translate-x-[2px]" aria-hidden />
      </span>
    </Link>
  );
}
