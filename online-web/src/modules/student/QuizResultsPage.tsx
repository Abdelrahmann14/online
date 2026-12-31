import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button, Collapse, EmptyState, ErrorState, Loader, PageHeader, Pagination, SearchInput, TableBar } from "@/components/ui";
import { ChevronDown, ChevronLeft, ClipboardCheck, Clock, Eye } from "@/components/icons";
import { formatStamp } from "@/lib/format";
import { useClientPaging } from "@/lib/hooks";
import { pts, quizResults, shortDuration, type QuizResultRow } from "./examApi";
import { groupByExam, standingCounts, type ExamGroup, type ExamStanding } from "./examResults";

const auto = (r: QuizResultRow) => r.auto_submitted || r.status === "expired";

/** "في 12 د 30 ث من 30 د" */
export function attemptTimeText(r: QuizResultRow): string | null {
  if (r.time_spent_seconds == null) return null;
  return `في ${shortDuration(r.time_spent_seconds)}${r.duration_minutes > 0 ? ` من ${r.duration_minutes} د` : ""}`;
}

/** "محاولة واحدة / محاولتان / 3 محاولات / 11 محاولة" */
export function attemptsLabel(n: number): string {
  if (n === 1) return "محاولة واحدة";
  if (n === 2) return "محاولتان";
  if (n >= 3 && n <= 10) return `${n} محاولات`;
  return `${n} محاولة`;
}

/** When a hidden score shows up. */
function pendingText(r: QuizResultRow): string {
  return r.result_available_at ? `ستظهر النتيجة ${formatStamp(r.result_available_at)}` : "سيعلن المدرس النتيجة";
}

const TONE: Record<ExamStanding, string> = {
  passed: "text-success-fg",
  failed: "text-danger-fg",
  pending: "text-mid-gray",
};

/** The arc is a chart mark: the charts' purple, not the colour of the word. */
const ARC: Record<ExamStanding, string> = {
  passed: "text-chart-1",
  failed: "text-danger-fg",
  pending: "text-mid-gray",
};

/** Score ring: the number is the hero, the arc says how far it got. */
export function ScoreRing({ pct, standing, size = 76 }: { pct: number | null; standing: ExamStanding; size?: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const len = pct == null ? 0 : (Math.max(0, Math.min(100, pct)) / 100) * c;
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${ARC[standing]}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 72 72" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" stroke="var(--color-fog)" strokeWidth="6" />
        <circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${len} ${c - len}`}
          className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      {pct == null ? (
        <Clock className="relative size-[22px]" aria-label="لم تظهر النتيجة بعد" />
      ) : (
        <bdi dir="ltr" className="relative font-numeric text-body font-bold text-strong" style={{ fontSize: size > 90 ? 26 : undefined }}>
          {Math.round(pct)}%
        </bdi>
      )}
    </span>
  );
}

/** "40% ← 75% ← 90%": how the score moved, oldest first (RTL reads start → end). */
function Progression({ attempts }: { attempts: QuizResultRow[] }) {
  const seen = attempts.filter((r) => r.result_visible && r.score_pct != null).slice(0, 5).reverse();
  if (seen.length < 2) return null;
  return (
    <div className="flex shrink-0 flex-col gap-6 max-sm:w-full sm:items-end">
      <span className="text-caption text-mid-gray">درجاتك من أول محاولة</span>
      <ol className="flex flex-wrap items-center gap-6">
        {seen.map((r, i) => (
          <li key={r.attempt_id} className="flex items-center gap-6">
            {i > 0 && <ChevronLeft className="size-[14px] text-steel" aria-hidden />}
            <bdi
              dir="ltr"
              className={`rounded-pills px-10 py-4 font-numeric text-body-sm font-semibold ${r.passed ? "bg-success-soft text-success-fg" : "bg-danger-soft text-danger-fg"}`}
            >
              {Math.round(r.score_pct!)}%
            </bdi>
          </li>
        ))}
      </ol>
    </div>
  );
}

const STANDING_LABEL: Record<ExamStanding, string> = { passed: "ناجح", failed: "غير ناجح", pending: "بانتظار النتيجة" };
const STANDING_CHIP: Record<ExamStanding, string> = {
  passed: "bg-success-soft text-success-fg",
  failed: "bg-danger-soft text-danger-fg",
  pending: "bg-fog text-charcoal",
};

export function StandingChip({ standing }: { standing: ExamStanding }) {
  return (
    <span className={`inline-flex items-center rounded-badges px-10 py-4 text-caption font-semibold ${STANDING_CHIP[standing]}`}>
      {STANDING_LABEL[standing]}
    </span>
  );
}

export function ReviewLink({ r, label = "راجع إجاباتك" }: { r: QuizResultRow; label?: string }) {
  if (!r.result_visible || r.status === "in_progress") return null;
  if (r.answers_visible === false) return <span className="px-10 py-6 text-caption text-mid-gray">الإجابات الصحيحة بعد آخر محاولة</span>;
  return (
    <Link
      to={`/user/attempts/${r.attempt_id}/review`}
      className="inline-flex items-center gap-6 whitespace-nowrap rounded-buttons px-10 py-6 text-body-sm font-semibold text-brand hover:bg-purple-haze"
    >
      <Eye className="size-[16px]" aria-hidden />
      {label}
    </Link>
  );
}

/** Score as a bar, with a tick where passing starts. */
function ScoreBar({ r }: { r: QuizResultRow }) {
  const pass = r.pass_percentage;
  const pct = Math.max(0, Math.min(100, r.score_pct ?? 0));
  return (
    <div className="flex min-w-0 flex-1 items-center gap-12">
      <div className="relative h-[8px] min-w-[5rem] flex-1 rounded-pills bg-fog">
        <div
          className={`absolute inset-y-0 start-0 rounded-pills ${r.passed ? "bg-chart-1" : "bg-danger-fg"}`}
          style={{ width: `${pct}%` }}
        />
        {pass != null && (
          <span
            aria-hidden
            title={`نسبة النجاح ${pass}%`}
            className="absolute -inset-y-[4px] w-[2px] rounded-pills bg-strong/60"
            style={{ insetInlineStart: `${pass}%` }}
          />
        )}
      </div>
      <span className="shrink-0 text-body-sm text-charcoal">
        <bdi dir="ltr" className="font-numeric font-semibold text-strong">{pts(r.score_pct ?? 0)}%</bdi>
        {r.score_points != null && (
          <span className="text-caption text-mid-gray">
            {" "}· <bdi dir="ltr" className="font-numeric">{pts(r.score_points)}</bdi> من <bdi dir="ltr" className="font-numeric">{pts(r.total_points)}</bdi>
          </span>
        )}
      </span>
    </div>
  );
}

function AttemptRow({ r }: { r: QuizResultRow }) {
  const time = attemptTimeText(r);
  return (
    <li className="flex flex-col gap-10 rounded-buttons border border-fog px-16 py-12 sm:flex-row sm:items-center sm:gap-16">
      <div className="flex shrink-0 items-baseline justify-between gap-8 sm:w-[10rem] sm:flex-col sm:items-start sm:gap-0">
        <span className="text-body-sm font-semibold text-strong">
          المحاولة <span className="font-numeric">{r.attempt_no}</span>
        </span>
        {r.submitted_at && <span className="text-caption text-mid-gray">{formatStamp(r.submitted_at)}</span>}
      </div>
      {r.result_visible && r.score_pct != null ? <ScoreBar r={r} /> : <span className="flex-1 text-body-sm text-mid-gray">{pendingText(r)}</span>}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-12 gap-y-4 sm:justify-end">
        <span className="text-caption text-mid-gray">
          {time ?? ""}
          {auto(r) && <span className="font-semibold text-charcoal">{time ? " · " : ""}تم التسليم تلقائيًا</span>}
        </span>
        <ReviewLink r={r} label="راجع" />
      </div>
    </li>
  );
}

/** One exam: best score up front, the latest attempt, then every attempt on demand. */
export function ExamResultCard({ g }: { g: ExamGroup }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const many = g.attempts.length > 1;
  return (
    <li className="flex flex-col rounded-cards border border-fog bg-pure-white shadow-card">
      <div className="flex flex-wrap items-center gap-16 p-16 sm:flex-nowrap sm:gap-20 sm:p-20">
        <ScoreRing pct={g.best?.score_pct ?? null} standing={g.standing} />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
            <h3 className="min-w-0 break-words text-body font-bold text-strong">{g.exam_name}</h3>
            <StandingChip standing={g.standing} />
          </div>
          {g.lecture_name && <p className="truncate text-caption text-mid-gray">{g.lecture_name}</p>}
          <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-body-sm text-charcoal">
            {g.best ? (
              <span>
                {many ? "أفضل نتيجة" : "نتيجتك"}{" "}
                {g.best.score_points != null && (
                  <>
                    <bdi dir="ltr" className="font-numeric font-semibold text-strong">{pts(g.best.score_points)}</bdi> من{" "}
                    <bdi dir="ltr" className="font-numeric">{pts(g.best.total_points)}</bdi>
                  </>
                )}
              </span>
            ) : (
              <span>{pendingText(g.latest)}</span>
            )}
            {g.pass_percentage != null && (
              <span className="text-caption text-mid-gray">
                <span className="hidden sm:inline">· </span>نسبة النجاح <bdi dir="ltr" className="font-numeric">{g.pass_percentage}%</bdi>
              </span>
            )}
          </p>
        </div>
        <Progression attempts={g.attempts} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-8 border-t border-fog px-10 py-8 sm:px-12">
        <button
          type="button"
          id={`${uid}-head`}
          aria-expanded={open}
          aria-controls={`${uid}-panel`}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-6 rounded-buttons px-10 py-6 text-body-sm font-semibold text-charcoal hover:bg-purple-haze focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40"
        >
          {attemptsLabel(g.attempts.length)}
          {g.latest.submitted_at && <span className="font-normal text-mid-gray">· آخرها {formatStamp(g.latest.submitted_at)}</span>}
          <ChevronDown className={`size-[16px] shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <ReviewLink r={g.latest} label={many ? "راجع آخر محاولة" : "راجع إجاباتك"} />
      </div>

      <Collapse open={open} id={`${uid}-panel`} labelledBy={`${uid}-head`} className="px-12 pb-12 sm:px-16 sm:pb-16">
        <ol className="flex flex-col gap-8">
          {g.attempts.map((r) => (
            <AttemptRow key={r.attempt_id} r={r} />
          ))}
        </ol>
      </Collapse>
    </li>
  );
}

type Filter = "all" | ExamStanding;
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "كل الامتحانات" },
  { key: "passed", label: "نجحت فيها" },
  { key: "failed", label: "لم تنجح فيها" },
  { key: "pending", label: "بانتظار نتيجتها" },
];

export function QuizResultsPage() {
  const resultsQ = useQuery({ queryKey: ["quiz-results"], queryFn: quizResults });
  const groups = useMemo(() => groupByExam(resultsQ.data ?? []), [resultsQ.data]);
  const counts = standingCounts(groups);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const filtering = !!q.trim() || filter !== "all";
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return groups.filter(
      (g) =>
        (filter === "all" || g.standing === filter) &&
        (!needle || g.exam_name.toLowerCase().includes(needle) || (g.lecture_name ?? "").toLowerCase().includes(needle)),
    );
  }, [groups, q, filter]);
  const paging = useClientPaging(rows);
  const clear = () => {
    setQ("");
    setFilter("all");
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-24">
      <PageHeader title="نتائج الامتحانات" />

      {resultsQ.isError ? (
        <ErrorState message="تعذّر تحميل النتائج" error={resultsQ.error} onRetry={() => resultsQ.refetch()} />
      ) : resultsQ.isLoading ? (
        <Loader />
      ) : groups.length === 0 ? (
        <div className="rounded-cards border border-fog bg-pure-white">
          <EmptyState
            icon={ClipboardCheck}
            title="لا توجد نتائج امتحانات بعد"
            hint="ستظهر نتائجك هنا بعد تسليم أول امتحان في أي محاضرة."
            action={
              <Link to="/user/my-lectures" className="text-body-sm font-semibold text-brand hover:underline">
                اذهب إلى محاضراتك
              </Link>
            }
          />
        </div>
      ) : (
        <>
          {/* Summary that doubles as the filter */}
          <div role="group" aria-label="فلترة حسب النتيجة" className="grid grid-cols-2 gap-10 sm:grid-cols-4">
            {FILTERS.map((f) => {
              const active = filter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(f.key)}
                  className={`flex flex-col items-start gap-4 rounded-cards border px-16 py-12 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 ${
                    active ? "border-aubergine bg-purple-haze" : "border-fog bg-pure-white hover:bg-purple-haze"
                  }`}
                >
                  <span className={`font-numeric text-subheading font-bold leading-none ${f.key === "all" ? "text-strong" : TONE[f.key]}`}>
                    {counts[f.key]}
                  </span>
                  <span className="text-body-sm text-charcoal">{f.label}</span>
                </button>
              );
            })}
          </div>

          {groups.length > 4 && (
            <div className="flex flex-wrap items-end gap-12">
              <SearchInput label="بحث" value={q} onChange={setQ} placeholder="اسم الامتحان أو المحاضرة" className="w-full sm:w-[22rem]" />
              {filtering && (
                <Button variant="ghost" onClick={clear}>
                  مسح الفلاتر
                </Button>
              )}
            </div>
          )}

          {rows.length === 0 ? (
            <div className="rounded-cards border border-fog bg-pure-white">
              <EmptyState
                compact
                title="لا توجد امتحانات مطابقة"
                action={<Button variant="outline" onClick={clear}>اعرض كل الامتحانات</Button>}
              />
            </div>
          ) : (
            <>
              {rows.length > 10 && <TableBar label="عدد الامتحانات" total={paging.total} size={paging.size} onSize={paging.setSize} />}
              <ul className="flex flex-col gap-12">
                {paging.pageRows.map((g) => (
                  <ExamResultCard key={g.exam_item_id} g={g} />
                ))}
              </ul>
              <Pagination page={paging.page} totalPages={paging.totalPages} onPage={paging.setPage} />
            </>
          )}
        </>
      )}
    </div>
  );
}
