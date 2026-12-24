import { useId, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { BackLink, Button, Collapse, EmptyState, ErrorState, Field, FieldError, Loader, Modal } from "@/components/ui";
import { ChevronDown, ChevronLeft, CircleCheck, Clock, Layers, Lock, MonitorPlay, School, Ticket } from "@/components/icons";
import { errorMessage } from "@/lib/api";
import { formatHours, formatMoney, formatNumber } from "@/lib/format";
import { catalogCourse, courseImageUrl, type CatalogCourseDetail, type CatalogLecture } from "./catalog";
import { CourseCover, CourseStats } from "./CourseCard";
import { buyLecture } from "./redeemApi";

/** One course: its lectures newest first, beside a pinned full-height course
 *  card (cover, details, stats). Each lecture opens in
 *  place to buy it (code, or straight in when free) or to enter it. */
export function StudentCourseDetailPage() {
  const { id = "" } = useParams();
  const courseQ = useQuery({ queryKey: ["catalog", "course", id], queryFn: () => catalogCourse(id) });
  const course = courseQ.data;
  const lectures = course?.lectures ?? [];
  // The newest lecture starts open (undefined = untouched); the student's own
  // choice wins after that, including closing it.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const openId = picked === undefined ? (lectures[lectures.length - 1]?.id ?? null) : picked;
  const owned = lectures.filter((l) => l.enrolled).length;
  const [buying, setBuying] = useState<CatalogLecture | null>(null);

  return (
    <div className="flex flex-col gap-24">
      {/* Wide screens: the back link heads the lectures column instead, so the
          course card starts level with it. */}
      <div className={course ? "lg:hidden" : ""}>
        <BackLink to="/user" label="الكورسات" />
      </div>

      {courseQ.isLoading ? (
        <Loader />
      ) : courseQ.isError ? (
        <ErrorState message="تعذّر تحميل الكورس" error={courseQ.error} onRetry={() => courseQ.refetch()} />
      ) : course ? (
        // RTL: lectures take the start (right) column; the course card sits on
        // the end (left), full height and pinned while the list scrolls.
        <div className="grid grid-cols-1 items-start gap-24 lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_30rem] xl:gap-32 2xl:grid-cols-[minmax(0,1fr)_34rem]">
          <section className="flex flex-col gap-12">
            <div className="mb-12 hidden lg:block">
              <BackLink to="/user" label="الكورسات" />
            </div>
            {lectures.length > 0 && <OwnedProgress owned={owned} total={lectures.length} />}
            <div className="mt-8 flex flex-wrap items-baseline justify-between gap-8">
              <h2 className="text-body font-bold text-strong">محاضرات الكورس</h2>
              {lectures.length > 1 && <span className="text-caption text-mid-gray">الأحدث أولًا</span>}
            </div>
            {lectures.length === 0 ? (
              <div className="rounded-cards border border-fog bg-pure-white">
                <EmptyState icon={Layers} title="لا توجد محاضرات في هذا الكورس بعد" />
              </div>
            ) : (
              <ol className="flex flex-col gap-10">
                {/* Server sends oldest first; the number stays the lecture's own. */}
                {lectures
                  .map((l, i) => ({ l, i }))
                  .reverse()
                  .map(({ l, i }) => (
                    <LectureRow
                      key={l.id}
                      lecture={l}
                      index={i}
                      open={openId === l.id}
                      onToggle={() => setPicked(openId === l.id ? null : l.id)}
                      onBuy={() => setBuying(l)}
                      courseId={id}
                    />
                  ))}
              </ol>
            )}
            {lectures.length > 0 && owned < lectures.length && <HowToUnlock />}
          </section>
          <CourseAside course={course} lectureCount={lectures.length} />
        </div>
      ) : null}

      <BuyModal lecture={buying} courseId={id} onClose={() => setBuying(null)} />
    </div>
  );
}

/** The real steps to open a paid lecture, under the list while some are still locked. */
function HowToUnlock() {
  const steps = [
    { icon: Ticket, title: "احصل على كود الحصة", hint: "من المدرس أو من السنتر." },
    { icon: Lock, title: "اضغط «شراء»", hint: "على المحاضرة التي تريد فتحها." },
    { icon: CircleCheck, title: "أدخل الكود", hint: "ستجد المحاضرة بعدها في «محاضراتي»." },
  ];
  return (
    <section className="mt-16 rounded-cards border border-dashed border-accent-line p-20" aria-labelledby="unlock-steps">
      <h2 id="unlock-steps" className="text-body font-bold text-strong">كيف تفتح محاضرة؟</h2>
      <ol className="mt-16 grid grid-cols-1 gap-16 sm:grid-cols-3">
        {steps.map((st, i) => (
          <li key={st.title} className="flex items-start gap-12">
            <span className="relative flex size-[44px] shrink-0 items-center justify-center rounded-cards bg-purple-haze text-brand">
              <st.icon className="size-[20px]" aria-hidden />
              <span className="absolute -end-[6px] -top-[6px] flex size-[20px] items-center justify-center rounded-full bg-strong font-numeric text-[11px] font-bold text-canvas">
                {i + 1}
              </span>
            </span>
            <div className="min-w-0">
              <p className="text-body-sm font-bold text-strong">{st.title}</p>
              <p className="mt-4 text-caption text-mid-gray">{st.hint}</p>
            </div>
          </li>
        ))}
      </ol>
      <Link to="/user/redeem" className="mt-16 inline-flex items-center gap-6 text-body-sm font-bold text-brand hover:underline">
        <Ticket className="size-[16px]" aria-hidden />
        لديك كود؟ فعّله من هنا
      </Link>
    </section>
  );
}

/** How much of the course the student owns, and what to do about the rest. */
function OwnedProgress({ owned, total }: { owned: number; total: number }) {
  const all = owned === total;
  const pct = Math.round((owned / total) * 100);
  return (
    <div className="flex flex-col gap-12 rounded-cards border border-fog bg-pure-white p-20 shadow-card sm:flex-row sm:items-center sm:gap-24">
      <div className="flex items-center gap-12">
        <span className={`flex size-[48px] shrink-0 items-center justify-center rounded-cards ${all ? "bg-success-soft text-success-fg" : "bg-purple-haze text-brand"}`}>
          {all ? <CircleCheck className="size-[22px]" aria-hidden /> : <Layers className="size-[22px]" aria-hidden />}
        </span>
        <div className="min-w-0">
          <p className="text-body font-bold text-strong">
            {all ? "اشتريت جميع محاضرات الكورس" : (
              <>
                اشتريت <bdi className="font-numeric">{formatNumber(owned)}</bdi> من <bdi className="font-numeric">{formatNumber(total)}</bdi> محاضرات
              </>
            )}
          </p>
        </div>
      </div>
      <div className="flex flex-1 items-center gap-12 sm:max-w-[22rem] sm:ms-auto">
        <div className="h-[8px] flex-1 overflow-hidden rounded-pills bg-fog" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="المحاضرات التي اشتريتها">
          <div className="h-full rounded-pills bg-success-fg transition-[width] duration-700" style={{ width: `${pct}%` }} />
        </div>
        <bdi dir="ltr" className="font-numeric text-body-sm font-bold text-strong">{pct}%</bdi>
      </div>
    </div>
  );
}

/* ───────────────────────────── Course card ───────────────────────────── */

function CourseAside({ course, lectureCount }: { course: CatalogCourseDetail; lectureCount: number }) {
  const img = courseImageUrl(course.id, course.image_version);
  const center = course.type === "center";
  return (
    <aside className="order-first flex flex-col overflow-hidden rounded-[24px] border border-fog bg-pure-white shadow-card lg:sticky lg:top-[88px] lg:order-none lg:h-[calc(100vh/0.9_-_112px)]">
      {/* Covers are square posters: shown whole, a blurred copy fills the sides. */}
      <div className="relative h-[240px] w-full shrink-0 overflow-hidden bg-canvas sm:h-[280px] 2xl:h-[340px]">
        {img ? (
          <>
            <img src={img} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover opacity-70 blur-2xl" />
            <span aria-hidden className="absolute inset-0 bg-black/25" />
            <img src={img} alt="" className="relative mx-auto h-full w-auto max-w-full object-contain drop-shadow-[0_20px_40px_rgba(0,0,0,0.45)]" />
          </>
        ) : (
          <CourseCover src={null} name={course.name} className="size-full [&>span]:!text-[10rem]" />
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto p-20">
        <div className="flex flex-wrap items-center gap-8">
          {course.grade_label && (
            <span className="rounded-pills bg-purple-haze px-12 py-4 text-caption font-bold text-brand">{course.grade_label}</span>
          )}
          <span className="inline-flex items-center gap-6 rounded-pills bg-purple-haze px-12 py-4 text-caption font-bold text-brand">
            {center ? <School className="size-[14px]" aria-hidden /> : <MonitorPlay className="size-[14px]" aria-hidden />}
            {center ? "كورس سنتر" : "كورس أونلاين"}
          </span>
        </div>
        <h1 className="text-[26px] font-extrabold leading-tight text-strong sm:text-[30px]">{course.name}</h1>
        {course.description && <p className="whitespace-pre-line text-body leading-relaxed text-charcoal">{course.description}</p>}
      </div>

      <div className="shrink-0 p-20 pt-0">
        <CourseStats lectures={lectureCount} seconds={course.total_seconds} price={course.total_price} className="rounded-buttons py-12" />
      </div>
    </aside>
  );
}

/* ───────────────────────────── Lecture row ───────────────────────────── */

function LectureRow({
  lecture: l,
  index,
  open,
  onToggle,
  onBuy,
  courseId,
}: {
  lecture: CatalogLecture;
  index: number;
  open: boolean;
  onToggle: () => void;
  onBuy: () => void;
  courseId: string;
}) {
  const uid = useId();
  const nav = useNavigate();
  const qc = useQueryClient();
  const free = l.price <= 0;

  // Free lecture: "شراء" enrolls at once and opens it.
  const takeFree = useMutation({
    mutationFn: () => buyLecture(l.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["catalog", "course", courseId] });
      qc.invalidateQueries({ queryKey: ["catalog", "my-lectures"] });
      nav(`/user/lectures/${l.id}`);
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر فتح الحصة")),
  });

  return (
    <li
      className={`overflow-hidden rounded-cards border bg-pure-white shadow-card transition ${
        open ? "border-accent-line" : "border-fog hover:border-accent-line"
      }`}
    >
      <button
        type="button"
        id={`${uid}-head`}
        aria-expanded={open}
        aria-controls={`${uid}-panel`}
        onClick={onToggle}
        className="flex w-full items-center gap-12 p-16 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-aubergine/40 sm:gap-16 sm:px-20"
      >
        <span className="flex size-[40px] shrink-0 items-center justify-center rounded-buttons bg-purple-haze font-numeric text-body-sm font-bold text-brand">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold text-strong">{l.name}</p>
          <p className="flex flex-wrap items-center gap-x-8 text-caption text-mid-gray">
            <span>
              <span className="font-numeric">{formatNumber(l.item_count)}</span> عنصر
            </span>
            {l.total_seconds > 0 && (
              <span className="inline-flex items-center gap-4">
                <Clock className="size-[12px]" aria-hidden />
                {formatHours(l.total_seconds)}
              </span>
            )}
          </p>
        </div>
        {l.enrolled ? (
          <span className="inline-flex shrink-0 items-center gap-4 rounded-pills bg-success-soft px-10 py-4 text-caption font-bold text-success-fg">
            <CircleCheck className="size-[14px]" aria-hidden />
            مشتراة
          </span>
        ) : (
          <span className="shrink-0 font-numeric text-body-sm font-bold text-money">{free ? "مجانية" : formatMoney(l.price)}</span>
        )}
        <ChevronDown className={`size-[18px] shrink-0 text-steel transition-transform duration-300 ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      <Collapse open={open} id={`${uid}-panel`} labelledBy={`${uid}-head`}>
        <div className="flex flex-col gap-12 border-t border-fog px-16 py-[14px] sm:flex-row sm:items-center sm:justify-between sm:px-20">
          {!l.enrolled && (
            <p className="flex items-start gap-8 text-body-sm text-charcoal">
              {free ? (
                "تفتح مباشرة دون كود."
              ) : (
                <>
                  <Lock className="mt-[3px] size-[14px] shrink-0 text-steel" aria-hidden />
                  تفتح الحصة بعد شرائها بكود.
                </>
              )}
            </p>
          )}
          {l.enrolled ? (
            <Link
              to={`/user/lectures/${l.id}`}
              className="inline-flex shrink-0 items-center justify-center gap-6 rounded-pills bg-aubergine px-24 py-10 text-body-sm font-bold text-white shadow-subtle-2 transition hover:bg-plum-shadow sm:ms-auto"
            >
              دخول
              <ChevronLeft className="size-[16px]" aria-hidden />
            </Link>
          ) : (
            <Button
              className="!rounded-pills px-24"
              loading={takeFree.isPending}
              onClick={() => (free ? takeFree.mutate() : onBuy())}
            >
              شراء
            </Button>
          )}
        </div>
      </Collapse>
    </li>
  );
}

/* ───────────────────────────── Buy with a code ───────────────────────────── */

function BuyModal({ lecture, courseId, onClose }: { lecture: CatalogLecture | null; courseId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setCode("");
    setError(null);
    onClose();
  };

  const buy = useMutation({
    mutationFn: () => buyLecture(lecture!.id, code.trim()),
    onSuccess: () => {
      toast.success("تم شراء الحصة");
      qc.invalidateQueries({ queryKey: ["catalog", "course", courseId] });
      qc.invalidateQueries({ queryKey: ["catalog", "my-lectures"] });
      close();
    },
    onError: (e) => setError(errorMessage(e, "تعذّر شراء الحصة")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setError("أدخل كود الحصة");
    setError(null);
    buy.mutate();
  };

  return (
    <Modal
      open={lecture != null}
      onClose={close}
      title={lecture ? `شراء: ${lecture.name}` : "شراء الحصة"}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={buy.isPending}>
            إلغاء
          </Button>
          <Button type="submit" form="buy-form" loading={buy.isPending}>
            <Ticket className="size-[16px]" />
            شراء
          </Button>
        </>
      }
    >
      <form id="buy-form" onSubmit={submit} className="flex flex-col gap-12" noValidate>
        <p className="text-body-sm text-charcoal">
          أدخل كود الحصة أو كود عرض يشملها. السعر{" "}
          <span className="font-numeric font-bold text-money">{lecture ? formatMoney(lecture.price) : ""}</span>.
        </p>
        <Field
          label="الكود"
          dir="ltr"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            if (error) setError(null);
          }}
        />
        {error && <FieldError message={error} />}
      </form>
    </Modal>
  );
}
