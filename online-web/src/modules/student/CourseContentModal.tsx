import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button, EmptyState, ErrorState, Loader, Modal } from "@/components/ui";
import { CircleCheck, ClipboardCheck, Clock, Layers, MonitorPlay } from "@/components/icons";
import { formatExams, formatHours, formatLectures, formatVideos } from "@/lib/format";
import { catalogCourse, type CatalogCourse, type CatalogLecture } from "./catalog";
import { Price } from "./CourseCard";

/** What is inside a course, read without leaving the courses page: every
 *  lecture with its description, contents and price, and the way in. */
export function CourseContentModal({ course, onClose }: { course: CatalogCourse | null; onClose: () => void }) {
  // Same key as the course page, so going in afterwards shows it at once.
  const detailQ = useQuery({
    queryKey: ["catalog", "course", course?.id],
    queryFn: () => catalogCourse(course!.id),
    enabled: course != null,
  });
  if (!course) return null;
  const lectures = detailQ.data?.lectures ?? [];

  return (
    <Modal
      open
      wide
      dismissible
      onClose={onClose}
      title={`محتوى كورس: ${course.name}`}
      footer={
        <div className="flex w-full flex-col gap-12 sm:flex-row sm:items-center sm:justify-between">
          <Price amount={course.total_price} />
          <div className="flex gap-8">
            <Link
              to={`/user/courses/${course.id}`}
              // Closed at once: a quick «back» must not land on the open dialog.
              onClick={onClose}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap rounded-pills bg-aubergine px-24 text-body-sm font-semibold text-white shadow-subtle-2 transition hover:bg-plum-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50"
            >
              ادخل إلى الكورس
            </Link>
            <Button variant="ghost" className="!rounded-pills" onClick={onClose}>
              إغلاق
            </Button>
          </div>
        </div>
      }
    >
      <p className="flex flex-wrap items-center gap-x-16 gap-y-4 text-body-sm font-semibold text-mid-gray">
        <span className="inline-flex items-center gap-6">
          <Layers className="size-[16px] shrink-0 text-brand" aria-hidden />
          {formatLectures(course.lecture_count)}
        </span>
        {course.total_seconds > 0 && (
          <span className="inline-flex items-center gap-6">
            <Clock className="size-[16px] shrink-0 text-brand" aria-hidden />
            {formatHours(course.total_seconds)}
          </span>
        )}
      </p>
      {course.description && (
        <p className="mt-12 whitespace-pre-line text-body-sm leading-relaxed text-charcoal">{course.description}</p>
      )}

      <div className="mt-20">
        {detailQ.isLoading ? (
          <Loader />
        ) : detailQ.isError && !detailQ.data ? (
          <ErrorState message="تعذّر تحميل محتوى الكورس" error={detailQ.error} onRetry={() => detailQ.refetch()} />
        ) : lectures.length === 0 ? (
          <EmptyState icon={Layers} title="لا توجد محاضرات في هذا الكورس بعد" />
        ) : (
          <ol className="flex flex-col divide-y divide-fog border-t border-fog">
            {lectures.map((l, i) => (
              <LectureLine key={l.id} lecture={l} number={i + 1} />
            ))}
          </ol>
        )}
      </div>
    </Modal>
  );
}

function LectureLine({ lecture: l, number }: { lecture: CatalogLecture; number: number }) {
  return (
    <li className="flex items-start gap-12 py-16 last:pb-0">
      <span
        aria-hidden
        className="flex size-[36px] shrink-0 items-center justify-center rounded-buttons bg-purple-haze font-numeric text-body-sm font-semibold text-brand"
      >
        {number}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-12">
          <h3 className="text-body font-bold leading-snug text-strong">{l.name}</h3>
          {l.enrolled ? (
            <span className="inline-flex shrink-0 items-center gap-4 text-caption font-semibold text-brand">
              <CircleCheck className="size-[14px]" aria-hidden />
              مفتوحة لك
            </span>
          ) : (
            <span className="shrink-0 whitespace-nowrap text-body-sm font-semibold text-money">
              {l.price > 0 ? (
                <>
                  <span className="font-numeric">{l.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span> جنيه
                </>
              ) : (
                "مجانية"
              )}
            </span>
          )}
        </div>
        {l.description && (
          <p className="mt-4 whitespace-pre-line text-body-sm leading-relaxed text-charcoal">{l.description}</p>
        )}
        <p className="mt-8 flex flex-wrap items-center gap-x-12 gap-y-4 text-caption text-mid-gray empty:hidden">
          {l.video_count > 0 && (
            <span className="inline-flex items-center gap-4">
              <MonitorPlay className="size-[14px]" aria-hidden />
              {formatVideos(l.video_count)}
            </span>
          )}
          {l.exam_count > 0 && (
            <span className="inline-flex items-center gap-4">
              <ClipboardCheck className="size-[14px]" aria-hidden />
              {formatExams(l.exam_count)}
            </span>
          )}
          {l.total_seconds > 0 && (
            <span className="inline-flex items-center gap-4">
              <Clock className="size-[14px]" aria-hidden />
              {formatHours(l.total_seconds)}
            </span>
          )}
        </p>
      </div>
    </li>
  );
}
