import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Card, EmptyState, ErrorState, Loader, PageHeader } from "@/components/ui";
import { BarChart3, ClipboardCheck, Layers, PlayCircle, Trophy } from "@/components/icons";
import { formatNumber, formatStamp } from "@/lib/format";
import { getStats } from "./videoApi";
import { pts, quizResults, type QuizResultRow } from "./examApi";
import { groupByExam, scoreTimeline, standingCounts } from "./examResults";
import { ExamResultCard, ScoreRing } from "./QuizResultsPage";

function Tile({ label, value, icon: Icon }: { label: string; value: React.ReactNode; icon: typeof Layers }) {
  return (
    <Card className="flex items-center gap-12 !p-16 sm:!p-20">
      <span className="flex size-[44px] shrink-0 items-center justify-center rounded-cards bg-purple-haze text-brand">
        <Icon className="size-[20px]" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="font-numeric text-subheading font-bold leading-none text-strong">{value}</p>
        <p className="mt-6 text-body-sm text-mid-gray">{label}</p>
      </div>
    </Card>
  );
}

/** Last attempts as columns, oldest at the start; a tick on each marks passing. */
function ScoreTrend({ rows }: { rows: QuizResultRow[] }) {
  if (rows.length === 0) {
    return <EmptyState compact icon={BarChart3} title="لا توجد درجات بعد" hint="ستظهر درجاتك هنا بعد إنهاء أول امتحان." />;
  }
  // On a phone ten columns are 20px each: whole numbers without the sign, and no names cut to one letter.
  const dense = rows.length > 5;
  return (
    <div className="flex flex-col gap-12">
      <ol className="flex h-[200px] items-end gap-8 border-b border-fog sm:gap-12" aria-label="درجاتك في آخر المحاولات">
        {rows.map((r) => {
          const pct = Math.max(0, Math.min(100, r.score_pct ?? 0));
          return (
            <li
              key={r.attempt_id}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-6"
              title={`${r.exam_name} · المحاولة ${r.attempt_no}${r.submitted_at ? ` · ${formatStamp(r.submitted_at)}` : ""}`}
            >
              <bdi dir="ltr" className="font-numeric text-caption font-semibold text-strong">
                {dense && <span className="sm:hidden">{Math.round(pct)}</span>}
                <span className={dense ? "max-sm:hidden" : ""}>{pts(pct)}%</span>
              </bdi>
              <div className="relative flex w-full max-w-[44px] flex-1 items-end">
                <div
                  className={`w-full rounded-t-[8px] transition-[height] duration-700 ease-out motion-reduce:transition-none ${r.passed ? "bg-chart-1" : "bg-danger-fg"}`}
                  style={{ height: `${Math.max(pct, 2)}%` }}
                />
                {r.pass_percentage != null && (
                  <span aria-hidden className="absolute -inset-x-[4px] h-[2px] rounded-pills bg-strong/60" style={{ bottom: `${r.pass_percentage}%` }} />
                )}
              </div>
              <span className="sr-only">
                {r.exam_name}، المحاولة {r.attempt_no}: {pts(pct)}%، {r.passed ? "ناجح" : "غير ناجح"}
              </span>
            </li>
          );
        })}
      </ol>
      <ol className={`gap-8 sm:flex sm:gap-12 ${dense ? "hidden" : "flex"}`} aria-hidden>
        {rows.map((r) => (
          <li key={r.attempt_id} className="min-w-0 flex-1 truncate text-center text-caption text-mid-gray">
            {r.exam_name}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-16 gap-y-4 text-caption text-charcoal">
        <span className="inline-flex items-center gap-6">
          <span className="size-[10px] rounded-[3px] bg-chart-1" aria-hidden />
          ناجح
        </span>
        <span className="inline-flex items-center gap-6">
          <span className="size-[10px] rounded-[3px] bg-danger-fg" aria-hidden />
          غير ناجح
        </span>
        {rows.some((r) => r.pass_percentage != null) && (
          <span className="inline-flex items-center gap-6">
            <span className="h-[2px] w-[14px] rounded-pills bg-strong/60" aria-hidden />
            درجة النجاح
          </span>
        )}
      </div>
    </div>
  );
}

export function StatsPage() {
  const statsQ = useQuery({ queryKey: ["stats"], queryFn: getStats });
  const resultsQ = useQuery({ queryKey: ["quiz-results"], queryFn: quizResults });
  const s = statsQ.data;
  const groups = useMemo(() => groupByExam(resultsQ.data ?? []), [resultsQ.data]);
  const counts = standingCounts(groups);
  const timeline = useMemo(() => scoreTimeline(resultsQ.data ?? []).slice(-10), [resultsQ.data]);
  const best = groups.reduce<QuizResultRow | null>((top, g) => (g.best && (!top || g.best.score_pct! > top.score_pct!) ? g.best : top), null);
  const avg = s?.average_score != null ? Math.round(s.average_score) : null;
  // What to work on first: exams not passed yet; otherwise the latest ones.
  const failed = groups.filter((g) => g.standing === "failed").slice(0, 3);
  const focus = failed.length > 0 ? failed : groups.slice(0, 3);

  // Both halves or neither: without the results, the page would say there are no
  // grades yet. A refresh that failed keeps what is already here.
  const failedQs = [statsQ, resultsQ].filter((q) => q.isError && !q.data);
  if (failedQs.length > 0) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-24">
        <PageHeader title="الإحصائيات" />
        <ErrorState
          message="تعذّر تحميل الإحصائيات"
          error={failedQs[0].error}
          onRetry={() => failedQs.forEach((q) => void q.refetch())}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-24">
      <PageHeader title="الإحصائيات" />

      {statsQ.isLoading || !s || resultsQ.isLoading ? (
        <Loader />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-16 lg:grid-cols-3">
            {/* The headline: average score */}
            <Card className="flex flex-col items-center justify-center gap-12 !p-24 text-center">
              <span className="text-body font-bold text-strong">متوسط درجاتك</span>
              {avg != null ? (
                <>
                  <ScoreRing pct={avg} standing="passed" size={150} />
                  <p className="text-body-sm text-mid-gray">من جميع الامتحانات التي ظهرت نتيجتها</p>
                  {best && (
                    <p className="inline-flex items-center gap-6 rounded-pills bg-purple-haze px-12 py-6 text-body-sm text-charcoal">
                      <Trophy className="size-[16px] shrink-0 text-brand" aria-hidden />
                      <span className="min-w-0 break-words">
                        أفضل نتيجة <bdi dir="ltr" className="font-numeric font-semibold text-strong">{pts(best.score_pct!)}%</bdi> في{" "}
                        <span className="font-semibold text-strong">{best.exam_name}</span>
                      </span>
                    </p>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center gap-8 py-16">
                  <ScoreRing pct={null} standing="pending" size={150} />
                  <p className="text-body-sm text-mid-gray">سيظهر متوسطك هنا بعد ظهور نتيجة أول امتحان.</p>
                </div>
              )}
            </Card>

            <Card className="flex flex-col gap-16 !p-24 lg:col-span-2">
              <div className="flex flex-wrap items-baseline justify-between gap-8">
                <h2 className="text-body font-bold text-strong">درجاتك محاولة بمحاولة</h2>
                {timeline.length > 1 && (
                  <span className="text-caption text-mid-gray">
                    آخر {timeline.length === 2 ? "محاولتين" : `${formatNumber(timeline.length)} محاولات`}، الأقدم أولًا
                  </span>
                )}
              </div>
              <ScoreTrend rows={timeline} />
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-12 sm:grid-cols-2 lg:grid-cols-4">
            <Tile icon={Layers} label="محاضرات مفعّلة لك" value={formatNumber(s.enrolled_lectures)} />
            <Tile icon={PlayCircle} label="فيديوهات أكملت مشاهدتها" value={formatNumber(s.completed_videos)} />
            <Tile icon={ClipboardCheck} label="امتحانات أنهيتها" value={formatNumber(s.completed_exams)} />
            <Tile
              icon={Trophy}
              label="امتحانات نجحت فيها"
              value={
                <bdi dir="ltr">
                  {formatNumber(counts.passed)}
                  <span className="text-body text-mid-gray"> / {formatNumber(counts.passed + counts.failed)}</span>
                </bdi>
              }
            />
          </div>

          {focus.length > 0 && (
            <section className="flex flex-col gap-12" aria-labelledby="focus-exams">
              <div className="flex flex-wrap items-baseline justify-between gap-8">
                <div>
                  <h2 id="focus-exams" className="text-body font-bold text-strong">
                    {failed.length > 0 ? "امتحانات تحتاج إلى مراجعتها" : "آخر امتحاناتك"}
                  </h2>
                  {failed.some((g) => g.latest.answers_visible !== false) && (
                    <p className="text-body-sm text-mid-gray">راجع إجاباتك الخاطئة فيها قبل إعادة المحاولة.</p>
                  )}
                </div>
                <Link to="/user/quizzesResults" className="text-body-sm font-semibold text-brand hover:underline">
                  كل النتائج
                </Link>
              </div>
              <ul className="flex flex-col gap-12">
                {focus.map((g) => (
                  <ExamResultCard key={g.exam_item_id} g={g} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
