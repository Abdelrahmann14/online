import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AuthedImage } from "@/components/AuthedImage";
import { Badge, Card, ErrorState, Loader, PageHeader } from "@/components/ui";
import { Check, X } from "@/components/icons";
import { clock, getAttemptReview, pts, type AttemptReview, type ReviewQuestion } from "./examApi";

/** "درجة / درجتين / 3 درجات / 11 درجة" */
export function pointsLabel(n: number): string {
  if (n === 1) return "درجة";
  if (n === 2) return "درجتين";
  if (n >= 3 && n <= 10) return `${n} درجات`;
  return `${pts(n)} درجة`;
}

/** "أنهيت الامتحان في 12:30 من 30:00" (untimed: "في 12:30"). */
export function TimeSpent({ seconds, durationMinutes, lead = "أنهيت الامتحان في" }: { seconds: number; durationMinutes: number; lead?: string }) {
  return (
    <>
      {lead} <bdi dir="ltr" className="font-numeric font-bold text-strong">{clock(seconds)}</bdi>
      {durationMinutes > 0 && (
        <>
          {" "}من <bdi dir="ltr" className="font-numeric">{clock(durationMinutes * 60)}</bdi>
        </>
      )}
    </>
  );
}

export const reviewKey = (attemptId: string) => ["attempt-review", attemptId] as const;

export function useAttemptReview(attemptId: string | null) {
  return useQuery({
    queryKey: reviewKey(attemptId ?? ""),
    queryFn: () => getAttemptReview(attemptId!),
    enabled: !!attemptId,
    staleTime: 5 * 60_000,
  });
}

/** Summary line + every question with the student's choice against the key. */
export function ReviewList({ review }: { review: AttemptReview }) {
  return (
    <div className="flex flex-col gap-16">
      <Card className="flex flex-wrap items-center gap-x-32 gap-y-8 !px-24 !py-20">
        {review.score_pct != null && (
          <span className="text-body text-charcoal">
            النتيجة <bdi dir="ltr" className="font-numeric text-subheading font-bold text-strong">{pts(review.score_pct)}%</bdi>
          </span>
        )}
        {review.score_points != null && (
          <span className="text-body text-charcoal">
            <bdi dir="ltr" className="font-numeric font-bold text-strong">{pts(review.score_points)}</bdi> من{" "}
            <bdi dir="ltr" className="font-numeric">{pts(review.total_points)}</bdi> درجة
          </span>
        )}
        {review.time_spent_seconds != null && (
          <span className="text-body text-charcoal">
            <TimeSpent seconds={review.time_spent_seconds} durationMinutes={review.duration_minutes} lead="الوقت" />
          </span>
        )}
        {review.passed != null && <Badge tone={review.passed ? "success" : "danger"}>{review.passed ? "ناجح" : "غير ناجح"}</Badge>}
      </Card>
      {/* Attempts from before exams were frozen (V34), whose questions were deleted since. */}
      {review.questions.length === 0 && <p className="text-center text-body-sm text-mid-gray">أسئلة هذه المحاولة لم تعد محفوظة.</p>}
      <ol className="flex flex-col gap-16">
        {review.questions.map((q, i) => (
          <li key={q.id}>
            <ReviewCard q={q} index={i} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function ReviewCard({ q, index }: { q: ReviewQuestion; index: number }) {
  const answered = q.chosen_ids.length > 0;
  const right = q.earned > 0;
  return (
    <Card className="flex flex-col gap-16 !p-20 sm:!p-32">
      <div className="flex flex-wrap items-center justify-between gap-8">
        <span className="flex items-center gap-8 text-body font-bold text-strong">
          <span className="flex size-[34px] items-center justify-center rounded-buttons bg-purple-haze font-numeric text-body-sm text-brand">{index + 1}</span>
          {q.multi && <span className="text-caption font-normal text-mid-gray">(أكثر من إجابة صحيحة)</span>}
        </span>
        <span className="flex items-center gap-8">
          {!answered ? <Badge>بدون إجابة</Badge> : right ? <Badge tone="success">صحيح</Badge> : <Badge tone="danger">خطأ</Badge>}
          <span className="text-body-sm text-mid-gray">
            <bdi dir="ltr" className="font-numeric font-bold text-strong">{pts(q.earned)} / {pts(q.points)}</bdi>
          </span>
        </span>
      </div>
      {q.text?.trim() && <p className="whitespace-pre-wrap break-words text-[19px] font-semibold leading-[1.9] text-strong sm:text-[21px]">{q.text}</p>}
      {q.has_image && (
        <AuthedImage
          path={`/questions/${q.id}/image`}
          version={q.image_version}
          alt={`صورة السؤال ${index + 1}`}
          className="max-h-[30rem] w-auto max-w-full self-start rounded-buttons border border-fog object-contain"
        />
      )}
      <ul className="flex flex-col gap-10">
        {q.choices.map((c) => {
          const chosen = q.chosen_ids.includes(c.id);
          const cls = c.is_correct
            ? "border-success-fg/60 bg-success-soft text-strong"
            : chosen
              ? "border-danger-fg/60 bg-danger-soft text-strong"
              : "border-fog text-charcoal";
          return (
            <li key={c.id} className={`flex min-h-[56px] items-center gap-12 rounded-buttons border px-16 py-10 text-body sm:text-[17px] ${cls}`}>
              <span
                aria-hidden
                className={`flex size-[26px] shrink-0 items-center justify-center rounded-pills ${
                  c.is_correct ? "bg-success-fg text-pure-white" : chosen ? "bg-danger-fg text-pure-white" : "border border-steel"
                }`}
              >
                {c.is_correct ? <Check className="size-[14px]" strokeWidth={3} /> : chosen ? <X className="size-[14px]" strokeWidth={3} /> : null}
              </span>
              <span className="min-w-0 flex-1 break-words">{c.text}</span>
              {chosen && <span className="shrink-0 text-body-sm font-bold">إجابتك</span>}
              {c.is_correct && !chosen && <span className="shrink-0 text-body-sm text-mid-gray">الإجابة الصحيحة</span>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** /user/attempts/:attemptId/review — opened from the results list. */
export function ExamReviewPage() {
  const { attemptId = "" } = useParams();
  const q = useAttemptReview(attemptId);
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-24">
      <PageHeader back={{ label: "النتائج", to: "/user/quizzesResults" }} eyebrow="مراجعة الإجابات" title={q.data?.exam_name ?? "مراجعة الامتحان"} />
      {q.isError ? (
        <ErrorState message="تعذّر تحميل المراجعة" error={q.error} onRetry={() => q.refetch()} />
      ) : q.data ? (
        <ReviewList review={q.data} />
      ) : (
        <Loader />
      )}
    </div>
  );
}
