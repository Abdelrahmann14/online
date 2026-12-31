import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button, EmptyState, ErrorState, Loader, PageHeader, SearchInput, Select } from "@/components/ui";
import { ChevronLeft, FileQuestion, Layers, PlayCircle, Ticket } from "@/components/icons";
import { formatDate, formatNumber } from "@/lib/format";
import { myLectures, type MyLecture } from "./catalog";
import { CourseTypeTabs } from "./CourseTypeTabs";

const isCenter = (l: MyLecture) => l.course_type === "center";

const SOURCE_LABELS: Record<string, string> = {
  voucher: "بكود محاضرة",
  offer: "ضمن عرض",
  manual: "مجانية أو من فريق المنصة",
};

/** "محاضراتي": every lecture the student has unlocked, one tap from its content. */
export function MyLecturesPage() {
  const lecturesQ = useQuery({ queryKey: ["catalog", "my-lectures"], queryFn: myLectures });
  const all = lecturesQ.data ?? [];
  const [q, setQ] = useState("");
  const [course, setCourse] = useState<string | null>(null);

  const courseOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const l of all) if (l.course_id && !seen.has(l.course_id)) seen.set(l.course_id, l.course_name);
    return [{ value: "", label: "الكل" }, ...[...seen].map(([value, label]) => ({ value, label }))];
  }, [all]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return all.filter(
      (l) =>
        (!course || l.course_id === course) &&
        (!term || l.name.toLowerCase().includes(term) || l.course_name.toLowerCase().includes(term)),
    );
  }, [all, q, course]);

  const filtering = !!q.trim() || !!course;

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title="محاضراتي"
        actions={
          <Link
            to="/user/redeem"
            className="inline-flex items-center gap-8 rounded-buttons border border-accent-line bg-pure-white px-16 py-10 text-body-sm font-semibold text-brand shadow-subtle-2 transition hover:bg-purple-haze"
          >
            <Ticket className="size-[16px]" />
            فعّل كود جديد
          </Link>
        }
      />

      {all.length > 0 && (
        <div className="flex flex-wrap items-end gap-12">
          <SearchInput label="بحث" value={q} onChange={setQ} placeholder="اسم المحاضرة أو الكورس" className="w-full sm:w-[18rem]" />
          {courseOptions.length > 2 && (
            <div className="w-full sm:w-[14rem]">
              <Select label="الكورس" value={course} onChange={(v) => setCourse(v || null)} options={courseOptions} placeholder="الكل" />
            </div>
          )}
        </div>
      )}

      {lecturesQ.isLoading ? (
        <Loader />
      ) : lecturesQ.isError && !lecturesQ.data ? (
        <ErrorState message="تعذّر تحميل محاضراتك" error={lecturesQ.error} onRetry={() => lecturesQ.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="لم تفعّل أي محاضرة بعد"
          hint="اشترِ حصة من صفحة الكورس أو فعّل كود عرض، وستظهر هنا مباشرة."
          action={
            <div className="flex flex-wrap justify-center gap-12">
              <Link to="/user/redeem" className="text-body-sm font-semibold text-brand hover:underline">
                فعّل كود
              </Link>
              <Link to="/user" className="text-body-sm font-semibold text-brand hover:underline">
                تصفّح الكورسات
              </Link>
            </div>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          compact
          title="لا توجد محاضرات مطابقة"
          hint="غيّر كلمة البحث أو الكورس."
          action={
            filtering && (
              <Button
                variant="outline"
                onClick={() => {
                  setQ("");
                  setCourse(null);
                }}
              >
                مسح الفلاتر
              </Button>
            )
          }
        />
      ) : (
        <CourseTypeTabs
          counts={{ center: rows.filter(isCenter).length, online: rows.filter((l) => !isCenter(l)).length }}
        >
          {(type) => {
            const shown = rows.filter((l) => isCenter(l) === (type === "center"));
            return shown.length === 0 ? (
              <EmptyState
                compact
                icon={Layers}
                title={
                  filtering
                    ? `لا توجد حصص ${type === "center" ? "سنتر" : "أونلاين"} مطابقة`
                    : type === "center"
                      ? "لا توجد حصص سنتر مفعّلة"
                      : "لا توجد حصص أونلاين مفعّلة"
                }
                hint={filtering ? "غيّر كلمة البحث أو الكورس." : "افتح الحصة من صفحة الكورس، وستظهر هنا."}
              />
            ) : (
              <ul className="grid gap-16 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {shown.map((l) => (
                  <li key={l.id}>
                    <LectureCard lecture={l} />
                  </li>
                ))}
              </ul>
            );
          }}
        </CourseTypeTabs>
      )}
    </div>
  );
}

function LectureCard({ lecture: l }: { lecture: MyLecture }) {
  const empty = l.video_count === 0 && l.exam_count === 0;
  return (
    <Link
      to={`/user/lectures/${l.id}`}
      state={{ from: { label: "محاضراتي" } }}
      className="group flex h-full flex-col overflow-hidden rounded-cards border border-fog bg-pure-white shadow-card transition hover:border-accent-line hover:shadow-pop"
    >
      <div className="flex items-center justify-between gap-8 bg-purple-haze px-16 py-10 text-caption">
        <span className="truncate font-semibold text-brand">{l.course_name}</span>
        {l.grade_label && <span className="shrink-0 text-mid-gray">{l.grade_label}</span>}
      </div>

      <div className="flex flex-1 flex-col gap-12 p-16">
        <h2 className="text-body font-bold text-strong">{l.name}</h2>
        <div className="flex flex-wrap gap-8 text-caption">
          {l.video_count > 0 && (
            <span className="inline-flex items-center gap-6 rounded-pills bg-soft-white px-10 py-4 text-charcoal ring-1 ring-fog">
              <PlayCircle className="size-[14px] text-brand" />
              <span className="font-numeric">{formatNumber(l.video_count)}</span> فيديو
            </span>
          )}
          {l.exam_count > 0 && (
            <span className="inline-flex items-center gap-6 rounded-pills bg-soft-white px-10 py-4 text-charcoal ring-1 ring-fog">
              <FileQuestion className="size-[14px] text-brand" />
              <span className="font-numeric">{formatNumber(l.exam_count)}</span> امتحان
            </span>
          )}
          {empty && <span className="text-mid-gray">سيضاف المحتوى قريبًا</span>}
        </div>
      </div>

      <div className="flex items-center justify-between gap-8 border-t border-fog px-16 py-12">
        <p className="text-caption text-mid-gray">
          تم التفعيل في {formatDate(l.enrolled_at)}
          {SOURCE_LABELS[l.source] && <span className="text-steel"> · {SOURCE_LABELS[l.source]}</span>}
        </p>
        <span className="inline-flex shrink-0 items-center gap-4 text-body-sm font-semibold text-brand">
          ادخل
          <ChevronLeft className="size-[16px] transition group-hover:-translate-x-[3px]" />
        </span>
      </div>
    </Link>
  );
}
