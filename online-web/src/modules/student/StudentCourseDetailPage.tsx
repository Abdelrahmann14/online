import { useEffect, useId, useRef, useState, type FormEvent, type Ref } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { BackLink, Button, Collapse, EmptyState, ErrorState, Field, FieldError, Loader, Modal } from "@/components/ui";
import { ChevronDown, ChevronLeft, CircleCheck, Clock, Layers, Lock, MonitorPlay, School, Ticket } from "@/components/icons";
import { errorMessage } from "@/lib/api";
import { formatHours, formatLectures, formatMoney, formatNumber } from "@/lib/format";
import { catalogCourse, courseImageUrl, refused, type CatalogCourseDetail, type CatalogLecture } from "./catalog";
import { CourseCover, CourseStats } from "./CourseCard";
import { buyLecture } from "./redeemApi";

/** One course: its lectures newest first, beside a pinned full-height course
 *  card (cover, details, stats). Each lecture opens in place to buy it with a
 *  code, to open it (free), or to enter it. */
export function StudentCourseDetailPage() {
  const { id = "" } = useParams();
  const courseQ = useQuery({ queryKey: ["catalog", "course", id], queryFn: () => catalogCourse(id) });
  const course = courseQ.data;
  const lectures = course?.lectures ?? [];
  // The newest lecture starts open (undefined = untouched); the student's own
  // choice wins after that, including closing it.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  // A lecture picked on the landing page (?lecture=) starts open instead, in view.
  const asked = useSearchParams()[0].get("lecture");
  const wanted = lectures.find((l) => l.id === asked)?.id;
  const openId = picked === undefined ? (wanted ?? lectures[lectures.length - 1]?.id ?? null) : picked;
  const wantedRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (wanted) wantedRow.current?.scrollIntoView({ block: "nearest" });
  }, [wanted]);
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
      ) : courseQ.isError && (!course || refused(courseQ.error)) ? (
        <ErrorState message="تعذّر تحميل الكورس" error={courseQ.error} onRetry={() => courseQ.refetch()} />
      ) : course ? (
        // RTL: lectures take the start (right) column; the course card sits on
        // the end (left), full height and pinned while the list scrolls.
        <div className="grid grid-cols-1 items-start gap-24 lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_30rem] xl:gap-32 2xl:grid-cols-[minmax(0,1fr)_34rem]">
          <section className="flex flex-col gap-12">
            <div className="mb-12 hidden lg:block">
              <BackLink to="/user" label="الكورسات" />
            </div>
            {lectures.length > 0 && <OwnedProgress owned={owned} total={lectures.length} free={course.total_price <= 0} />}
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
                      rowRef={l.id === wanted ? wantedRow : undefined}
                      lecture={l}
                      index={i}
                      open={openId === l.id}
                      onToggle={() => setPicked(openId === l.id ? null : l.id)}
                      onBuy={() => setBuying(l)}
                    />
                  ))}
              </ol>
            )}
            {lectures.some((l) => !l.enrolled && l.price > 0) && <HowToUnlock />}
          </section>
          <CourseAside course={course} lectureCount={lectures.length} />
        </div>
      ) : null}

      <BuyModal lecture={buying} onClose={() => setBuying(null)} />
    </div>
  );
}

/** A lecture was opened: every list that says what the student has, and the
 *  birthday box when it was its code. */
function refreshOwned(qc: QueryClient) {
  for (const key of ["catalog", "stats", "birthday-gift"]) qc.invalidateQueries({ queryKey: [key] });
}

/** "عنصر واحد", "عنصران", "5 عناصر", "12 عنصرًا". */
function itemsLabel(n: number): string {
  if (n === 0) return "لا يوجد محتوى بعد";
  if (n === 1) return "عنصر واحد";
  if (n === 2) return "عنصران";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "عناصر" : tail >= 11 ? "عنصرًا" : "عنصر"}`;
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
              <span className="absolute -end-[6px] -top-[6px] flex size-[20px] items-center justify-center rounded-full bg-strong font-numeric text-eyebrow font-semibold text-canvas">
                {i + 1}
              </span>
            </span>
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-strong">{st.title}</p>
              <p className="mt-4 text-caption text-mid-gray">{st.hint}</p>
            </div>
          </li>
        ))}
      </ol>
      <Link to="/user/redeem" className="mt-16 inline-flex items-center gap-6 text-body-sm font-semibold text-brand hover:underline">
        <Ticket className="size-[16px]" aria-hidden />
        لديك كود؟ فعّله من هنا
      </Link>
    </section>
  );
}

/** How much of the course the student owns. Nothing is "bought" in a free course. */
function OwnedProgress({ owned, total, free }: { owned: number; total: number; free: boolean }) {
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
            {all ? (free ? "فتحت جميع محاضرات الكورس" : "اشتريت جميع محاضرات الكورس") : (
              <>
                {free ? "فتحت" : "اشتريت"} <bdi className="font-numeric">{formatNumber(owned)}</bdi> من {formatLectures(total)}
              </>
            )}
          </p>
        </div>
      </div>
      <div className="flex flex-1 items-center gap-12 sm:max-w-[22rem] sm:ms-auto">
        <div className="h-[8px] flex-1 overflow-hidden rounded-pills bg-fog" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={free ? "المحاضرات التي فتحتها" : "المحاضرات التي اشتريتها"}>
          <div className="h-full rounded-pills bg-chart-1 transition-[width] duration-700" style={{ width: `${pct}%` }} />
        </div>
        <bdi dir="ltr" className="font-numeric text-body-sm font-semibold text-strong">{pct}%</bdi>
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
      {/* A 16:9 video thumbnail, shown whole. */}
      <CourseCover src={img} name={course.name} className="aspect-video w-full shrink-0" />

      <div className="flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto p-20">
        <div className="flex flex-wrap items-center gap-8">
          {course.grade_label && (
            <span className="rounded-pills bg-purple-haze px-12 py-4 text-caption font-semibold text-brand">{course.grade_label}</span>
          )}
          <span className="inline-flex items-center gap-6 rounded-pills bg-purple-haze px-12 py-4 text-caption font-semibold text-brand">
            {center ? <School className="size-[14px]" aria-hidden /> : <MonitorPlay className="size-[14px]" aria-hidden />}
            {center ? "كورس سنتر" : "كورس أونلاين"}
          </span>
        </div>
        <h1 className="text-subheading font-bold leading-tight text-strong sm:text-heading-sm">{course.name}</h1>
        {course.description && <p className="whitespace-pre-line text-body leading-relaxed text-charcoal [overflow-wrap:anywhere]">{course.description}</p>}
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
  rowRef,
}: {
  rowRef?: Ref<HTMLLIElement>;
  lecture: CatalogLecture;
  index: number;
  open: boolean;
  onToggle: () => void;
  onBuy: () => void;
}) {
  const uid = useId();
  const nav = useNavigate();
  const qc = useQueryClient();
  const free = l.price <= 0;

  // Free lecture: opens at once, without a code.
  const takeFree = useMutation({
    mutationFn: () => buyLecture(l.id),
    onSuccess: () => {
      refreshOwned(qc);
      nav(`/user/lectures/${l.id}`);
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر فتح الحصة")),
  });

  return (
    <li
      ref={rowRef}
      className={`scroll-my-[120px] overflow-hidden rounded-cards border bg-pure-white shadow-card transition ${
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
        <span className="flex size-[40px] shrink-0 items-center justify-center rounded-buttons bg-purple-haze font-numeric text-body-sm font-semibold text-brand">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold text-strong">{l.name}</p>
          <p className="flex flex-wrap items-center gap-x-8 text-caption text-mid-gray">
            <span>{itemsLabel(l.item_count)}</span>
            {l.total_seconds > 0 && (
              <span className="inline-flex items-center gap-4">
                <Clock className="size-[12px]" aria-hidden />
                {formatHours(l.total_seconds)}
              </span>
            )}
          </p>
        </div>
        {l.enrolled ? (
          <span className="inline-flex shrink-0 items-center gap-4 rounded-pills bg-success-soft px-10 py-4 text-caption font-semibold text-success-fg">
            <CircleCheck className="size-[14px]" aria-hidden />
            {free ? "مفتوحة" : "مشتراة"}
          </span>
        ) : (
          <span className="shrink-0 font-numeric text-body-sm font-semibold text-money">{free ? "مجانية" : formatMoney(l.price)}</span>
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
              className="inline-flex shrink-0 items-center justify-center gap-6 rounded-pills bg-aubergine px-24 py-10 text-body-sm font-semibold text-white shadow-subtle-2 transition hover:bg-plum-shadow sm:ms-auto"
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
              {free ? "فتح الحصة" : "شراء"}
            </Button>
          )}
        </div>
      </Collapse>
    </li>
  );
}

/* ───────────────────────────── Buy with a code ───────────────────────────── */

function BuyModal({ lecture, onClose }: { lecture: CatalogLecture | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const buy = useMutation({
    mutationFn: () => buyLecture(lecture!.id, code.trim()),
    onSuccess: (r) => {
      // Already open (another tab, by staff) or free by now: the code is still good.
      if (r.enrolled_lectures === 0 || r.target_type === "free") {
        toast.success("الحصة مفتوحة في حسابك دون الحاجة إلى الكود. لم يتم استخدامه، فاحتفظ به لحصة أخرى", { duration: 8000 });
      } else toast.success("تم شراء الحصة");
      refreshOwned(qc);
      reset();
    },
    onError: (e) => setError(errorMessage(e, "تعذّر شراء الحصة")),
  });

  const reset = () => {
    setCode("");
    setError(null);
    onClose();
  };
  // Stays open until the answer is here: it says whether the code was spent.
  const close = () => {
    if (!buy.isPending) reset();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (buy.isPending) return;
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
          <span className="font-numeric font-semibold text-money">{lecture ? formatMoney(lecture.price) : ""}</span>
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
