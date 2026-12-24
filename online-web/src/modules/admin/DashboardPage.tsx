import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthContext";
import { Card, ErrorState, Loader, PageHeader } from "@/components/ui";
import { BarList, ColumnChart, Sparkline, SplitBar } from "@/components/charts";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calendar,
  ChevronLeft,
  CircleCheck,
  ClipboardCheck,
  FileQuestion,
  FileText,
  Gift,
  GraduationCap,
  Layers,
  MessageCircle,
  PlayCircle,
  ShieldCheck,
  Tag,
  Ticket,
  Trophy,
  UserPlus,
  Users,
  Video,
} from "@/components/icons";
import { formatDateTime, formatHours, formatMoney, formatNumber } from "@/lib/format";
import {
  getDashboard,
  type Attention,
  type DashboardData,
  type DashboardEvent,
  type DashboardRange,
  type Kpi,
  type KpiKey,
} from "./dashboardApi";

/* ───────────────────────────── vocabulary ───────────────────────────── */

const RANGES: { days: DashboardRange; label: string }[] = [
  { days: 7, label: "7 أيام" },
  { days: 30, label: "30 يوم" },
  { days: 90, label: "90 يوم" },
];
const rangeText = (days: number) => (days === 7 ? "آخر 7 أيام" : `آخر ${days} يوم`);

type TileKey = Exclude<KpiKey, "value">;
const TILES: { key: TileKey; label: string; hint: string; chart: string; icon: typeof Users }[] = [
  { key: "signups", label: "طلاب جدد", hint: "حسابات تم إنشاؤها على المنصة", chart: "الطلاب الجدد", icon: UserPlus },
  { key: "enrollments", label: "محاضرات تم فتحها", hint: "مرة لكل محاضرة تُفتح لطالب", chart: "المحاضرات التي تم فتحها", icon: Layers },
  { key: "codes_used", label: "أكواد مستخدمة", hint: "أكواد فعّلها الطلاب", chart: "الأكواد المستخدمة", icon: Ticket },
  { key: "views", label: "مشاهدات فيديو", hint: "مرات تشغيل الفيديوهات", chart: "مشاهدات الفيديوهات", icon: PlayCircle },
  { key: "attempts", label: "امتحانات تم حلها", hint: "محاولات سلّمها الطلاب", chart: "الامتحانات التي تم حلها", icon: ClipboardCheck },
  { key: "questions", label: "أسئلة الطلاب", hint: "مرسلة إلى المدرس أسفل الفيديوهات", chart: "أسئلة الطلاب للمدرس", icon: MessageCircle },
];

const SOURCE_LABEL: Record<string, string> = { voucher: "بكود", offer: "بعرض", manual: "من الإدارة" };

/** yyyy-mm-dd for each day from `from` to `to` (inclusive), local dates. */
function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`).getTime();
  while (d.getTime() <= end) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "الآن";
  if (mins < 60) return `منذ ${mins} دقيقة`;
  const h = Math.round(mins / 60);
  if (h < 24) return `منذ ${h} ساعة`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? "أمس" : `منذ ${d} أيام`;
  return new Date(iso).toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "short" });
}

const pct = (n: number | null | undefined) => (n == null ? "لا يوجد" : `${Math.round(n)}%`);

/* ───────────────────────────── page ───────────────────────────── */

export function DashboardPage() {
  const [days, setDays] = useState<DashboardRange>(30);
  const [metric, setMetric] = useState<TileKey>("enrollments");
  const q = useQuery({
    queryKey: ["admin", "dashboard", days],
    queryFn: () => getDashboard(days),
    placeholderData: keepPreviousData,
  });

  const header = (
    <PageHeader
      eyebrow="نظرة عامة"
      title="الإحصائيات"
      actions={<RangeSwitch value={days} onChange={setDays} />}
    />
  );

  if (q.isLoading)
    return (
      <div className="flex flex-col gap-24">
        {header}
        <Loader />
      </div>
    );

  if (q.isError || !q.data)
    return (
      <div className="flex flex-col gap-24">
        {header}
        <ErrorState message="تعذّر تحميل الإحصائيات" error={q.error} onRetry={() => q.refetch()} />
      </div>
    );

  return (
    <div className="flex flex-col gap-24">
      {header}
      {/* A range switch keeps the old numbers on screen, dimmed, until the new ones land. */}
      <div className={`flex flex-col gap-24 transition-opacity duration-300 ${q.isFetching && q.isPlaceholderData ? "opacity-60" : ""}`} aria-busy={q.isFetching}>
        <Overview data={q.data} metric={metric} onMetric={setMetric} />
      </div>
    </div>
  );
}

function RangeSwitch({ value, onChange }: { value: DashboardRange; onChange: (d: DashboardRange) => void }) {
  return (
    <div role="radiogroup" aria-label="فترة الأرقام" className="flex rounded-pills border border-fog bg-pure-white p-4 shadow-subtle-2">
      {RANGES.map((r) => {
        const on = r.days === value;
        return (
          <button
            key={r.days}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(r.days)}
            className={`rounded-pills px-[14px] py-6 text-body-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 ${
              on ? "bg-aubergine text-white" : "text-charcoal hover:bg-purple-haze hover:text-strong"
            }`}
          >
            {r.label}
          </button>
        );
      })}
    </div>
  );
}

function Overview({ data, metric, onMetric }: { data: DashboardData; metric: TileKey; onMetric: (k: TileKey) => void }) {
  const kpi = useMemo(() => new Map(data.kpis.map((k) => [k.key, k])), [data.kpis]);
  const dates = useMemo(() => daysBetween(data.from, data.to), [data.from, data.to]);
  const active = TILES.find((t) => t.key === metric) ?? TILES[0];
  const activeKpi = kpi.get(metric);

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-16 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-16">
          <Hero data={data} value={kpi.get("value")} />
          <section aria-label="أرقام الفترة" className="grid grid-cols-2 gap-12 sm:gap-16 lg:grid-cols-3">
            {TILES.map((t) => {
              const k = kpi.get(t.key);
              return k ? <KpiTile key={t.key} meta={t} kpi={k} days={data.days} selected={t.key === metric} onSelect={() => onMetric(t.key)} /> : null;
            })}
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-16">
          <AttentionCard items={data.attention} />
          <TodayCard data={data} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-16 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card className="flex min-w-0 flex-col gap-16">
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div>
              <h2 className="text-body font-bold text-strong">{active.chart} حسب اليوم</h2>
              <p className="text-body-sm text-mid-gray">
                <bdi className="font-numeric font-bold text-strong">{formatNumber(activeKpi?.value ?? 0)}</bdi> في {rangeText(data.days)}
              </p>
            </div>
            <p className="text-caption text-mid-gray">اضغط على أي رقم بالأعلى لعرض تفاصيله هنا</p>
          </div>
          <ColumnChart key={`${metric}-${data.days}`} values={activeKpi?.series ?? []} dates={dates} label={active.chart} height={280} />
        </Card>
        <RecentCard events={data.recent} />
      </div>

      <div className="grid grid-cols-1 gap-16 lg:grid-cols-2 xl:grid-cols-3">
        <TopLecturesCard data={data} />
        <TopVideosCard data={data} />
        <div className="min-w-0 lg:col-span-2 xl:col-span-1">
          <TopStudentsCard data={data} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-16 lg:grid-cols-2">
        <ExamsCard data={data} />
        <CodesCard data={data} />
      </div>

      <div className="grid grid-cols-1 gap-16 lg:grid-cols-2">
        <StudentsCard data={data} />
        <PlatformCard data={data} />
      </div>
    </>
  );
}

/* ───────────────────────────── hero ───────────────────────────── */

/** The one big number: students on the platform, on the chrome's ink surface. */
function Hero({ data, value }: { data: DashboardData; value?: Kpi }) {
  const t = data.totals;
  const share = t.students ? Math.round((t.students_active / t.students) * 100) : 0;
  return (
    <section className="relative flex flex-col justify-between gap-24 overflow-hidden rounded-cards bg-ink p-20 text-on-ink shadow-card sm:p-24">
      <div aria-hidden className="pointer-events-none absolute -end-48 -top-48 size-[220px] rounded-full border-[28px] border-white/5" />
      <div className="relative flex flex-col gap-8">
        <span className="text-caption font-bold text-on-ink/70">الطلاب على المنصة</span>
        <span className="font-numeric text-[56px] font-bold leading-none text-white">{formatNumber(t.students)}</span>
        <ul className="mt-8 flex flex-wrap gap-x-20 gap-y-8 text-body-sm">
          <li>
            <bdi className="font-numeric font-bold text-white">+{formatNumber(t.students_new)}</bdi> سجّلوا في {rangeText(data.days)}
          </li>
          <li>
            <bdi className="font-numeric font-bold text-white">{formatNumber(t.students_active)}</bdi> تفاعلوا مع المنصة (
            <bdi className="font-numeric">{share}%</bdi>)
          </li>
        </ul>
      </div>
      <div className="relative flex flex-wrap items-end justify-between gap-12 border-t border-white/10 pt-16">
        <div className="flex flex-col gap-4">
          <span className="text-caption text-on-ink/70">قيمة المحاضرات التي تم فتحها بالأكواد والعروض</span>
          <span className="font-numeric text-subheading font-bold leading-none text-money-ink">{formatMoney(value?.value ?? 0)}</span>
          <span className="text-caption text-on-ink/60">محسوبة بسعر كل محاضرة، دون المحاضرات التي فتحتها الإدارة مجانًا.</span>
        </div>
        {value && <Delta value={value.value} previous={value.previous} days={data.days} onInk />}
      </div>
    </section>
  );
}

/* ───────────────────────────── needs attention ───────────────────────────── */

function AttentionCard({ items }: { items: Attention[] }) {
  const { hasPermission } = useAuth();
  return (
    <Card className="flex flex-col gap-12">
      <h2 className="text-body font-bold text-strong">تنبيهات</h2>
      {items.length === 0 ? (
        <div className="flex items-center gap-12 rounded-buttons bg-canvas p-12">
          <span className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-success-soft text-success-fg" aria-hidden>
            <CircleCheck className="size-[18px]" />
          </span>
          <p className="text-body-sm text-charcoal">لا توجد تنبيهات. تم الرد على كل الأسئلة، ولا توجد محاضرة أو امتحان منشور بدون محتوى.</p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-fog">
          {items.map((a) => (
            <AttentionRow key={a.key} a={a} can={hasPermission} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function AttentionRow({ a, can }: { a: Attention; can: (p: string) => boolean }) {
  let icon = MessageCircle;
  let title = "";
  let hint = "";
  let to: string | null = null;
  let cta = "";
  let links: { label: string; sub?: string; to: string | null }[] = [];
  switch (a.key) {
    case "unanswered":
      icon = MessageCircle;
      title = `${formatNumber(a.count)} سؤال بانتظار ردك`;
      hint = `من ${formatNumber(Number(a.items[0]?.detail ?? 0))} طالب`;
      to = can("read:comments") ? "/admin/comments" : null;
      cta = "الرد عليها";
      break;
    case "empty_lectures":
      icon = Layers;
      title = `${formatNumber(a.count)} محاضرة منشورة بدون محتوى`;
      hint = "يمكن للطالب شراؤها لكنه لن يجد فيها أي فيديو أو امتحان.";
      links = a.items.map((r) => ({ label: r.name ?? "", sub: r.detail ?? undefined, to: can("read:lecture:items") ? `/admin/courses/${r.course_id}/lectures/${r.lecture_id}` : null }));
      break;
    case "exams_no_questions":
      icon = FileQuestion;
      title = `${formatNumber(a.count)} امتحان بدون أسئلة`;
      hint = "سيفتحه الطالب ولن يجد فيه أسئلة.";
      links = a.items.map((r) => ({
        label: r.name ?? "",
        sub: r.detail ?? undefined,
        to: can("read:exams") ? `/admin/courses/${r.course_id}/lectures/${r.lecture_id}/items/${r.id}/questions` : null,
      }));
      break;
    case "empty_courses":
      icon = BookOpen;
      title = `${formatNumber(a.count)} كورس مفعّل بدون محاضرات منشورة`;
      hint = "يظهر للطلاب فارغًا.";
      links = a.items.map((r) => ({ label: r.name ?? "", sub: r.detail ?? undefined, to: can("read:courses") ? `/admin/courses/${r.course_id}/lectures` : null }));
      break;
    case "low_codes":
      icon = Ticket;
      title = `أوشكت الأكواد على النفاد في ${formatNumber(a.count)} صف`;
      hint = "صفوف بها محاضرات للبيع والمتبقي فيها أقل من 10 أكواد.";
      links = a.items.map((r) => ({ label: r.name ?? "", sub: `المتبقي ${formatNumber(Number(r.detail ?? 0))} كود`, to: null }));
      to = can("read:vouchers") ? "/admin/vouchers" : null;
      cta = "توليد أكواد";
      break;
  }
  const Icon = icon;
  return (
    <li className="flex gap-12 py-12 first:pt-0 last:pb-0">
      <span className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger-fg" aria-hidden>
        <Icon className="size-[18px]" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-8">
          <p className="text-body-sm font-bold text-strong">{title}</p>
          {to && (
            <Link to={to} className="inline-flex items-center gap-4 rounded-buttons px-6 py-[2px] text-caption font-bold text-brand hover:bg-purple-haze">
              {cta}
              <ChevronLeft className="size-[14px]" aria-hidden />
            </Link>
          )}
        </div>
        <p className="text-caption text-mid-gray">{hint}</p>
        {links.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-6">
            {links.map((l, i) => {
              const body = (
                <>
                  <span className="truncate font-bold text-strong">{l.label}</span>
                  {l.sub && <span className="truncate text-mid-gray">{l.sub}</span>}
                </>
              );
              return (
                <li key={i} className="min-w-0 max-w-full">
                  {l.to ? (
                    <Link to={l.to} className="flex max-w-full items-center gap-6 rounded-pills border border-fog px-10 py-4 text-caption transition hover:border-accent-line hover:bg-purple-haze">
                      {body}
                    </Link>
                  ) : (
                    <span className="flex max-w-full items-center gap-6 rounded-pills border border-fog px-10 py-4 text-caption">{body}</span>
                  )}
                </li>
              );
            })}
            {a.count > a.items.length && <li className="self-center text-caption text-mid-gray">و{formatNumber(a.count - a.items.length)} أخرى</li>}
          </ul>
        )}
      </div>
    </li>
  );
}

function TodayCard({ data }: { data: DashboardData }) {
  if (!data.birthdays.length && !data.upcoming_results.length) return null;
  return (
    <Card className="flex flex-col gap-12">
      <h2 className="text-body font-bold text-strong">قريبًا</h2>
      <ul className="flex flex-col gap-10">
        {data.birthdays.map((b, i) => (
          <li key={`b${i}`} className="flex items-center gap-10 text-body-sm">
            <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-purple-haze text-brand" aria-hidden>
              <Gift className="size-[16px]" />
            </span>
            <span className="min-w-0 text-charcoal">
              اليوم عيد ميلاد <span className="font-bold text-strong">{b.name}</span>
              {b.age != null && (
                <>
                  {" "}
                  (<bdi className="font-numeric">{b.age}</bdi> سنة)
                </>
              )}
              {b.grade && <span className="text-mid-gray"> · {b.grade}</span>}
            </span>
          </li>
        ))}
        {data.upcoming_results.map((r, i) => (
          <li key={`r${i}`} className="flex items-center gap-10 text-body-sm">
            <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-purple-haze text-brand" aria-hidden>
              <Calendar className="size-[16px]" />
            </span>
            <span className="min-w-0 text-charcoal">
              نتيجة <span className="font-bold text-strong">«{r.exam}»</span> ستظهر للطلاب {formatDateTime(r.at)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ───────────────────────────── KPIs ───────────────────────────── */

function Delta({ value, previous, days, onInk }: { value: number; previous: number; days: number; onInk?: boolean }) {
  const muted = onInk ? "text-on-ink/70" : "text-mid-gray";
  if (!value && !previous) return <span className={`text-caption ${muted}`}>صفر في هذه الفترة والفترة السابقة</span>;
  if (!previous) return <span className={`text-caption ${muted}`}>الفترة السابقة: 0</span>;
  const change = Math.round(((value - previous) / previous) * 100);
  if (change === 0) return <span className={`text-caption ${muted}`}>مثل الفترة السابقة</span>;
  const up = change > 0;
  const Arrow = up ? ArrowUp : ArrowDown;
  const chip = onInk ? "bg-white/10 text-white" : up ? "bg-success-soft text-success-fg" : "bg-danger-soft text-danger-fg";
  return (
    <span className="flex flex-wrap items-center gap-6">
      <span className={`inline-flex items-center gap-4 rounded-pills px-8 py-[2px] text-caption font-bold ${chip}`}>
        <Arrow className="size-[12px]" aria-hidden />
        <span className="sr-only">{up ? "زيادة" : "نقص"}</span>
        <bdi className="font-numeric">{Math.abs(change)}%</bdi>
      </span>
      <span className={`text-caption ${muted}`} title={`مقارنة بالفترة السابقة (${days} يوم)`}>
        عن الفترة السابقة
      </span>
    </span>
  );
}

function KpiTile({
  meta,
  kpi,
  days,
  selected,
  onSelect,
}: {
  meta: (typeof TILES)[number];
  kpi: Kpi;
  days: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const Icon = meta.icon;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`flex min-w-0 flex-col gap-10 rounded-cards border bg-pure-white p-16 text-start shadow-card transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 sm:p-20 ${
        selected ? "border-aubergine ring-1 ring-aubergine" : "border-fog hover:border-accent-line"
      }`}
    >
      <span className="flex items-start justify-between gap-8">
        <span className="flex min-w-0 flex-col">
          <span className="text-body-sm font-bold text-strong">{meta.label}</span>
          <span className="text-caption text-mid-gray">{meta.hint}</span>
        </span>
        <span className={`flex size-[32px] shrink-0 items-center justify-center rounded-buttons ${selected ? "bg-aubergine text-white" : "bg-purple-haze text-brand"}`} aria-hidden>
          <Icon className="size-[16px]" />
        </span>
      </span>
      <span className="flex items-end justify-between gap-8">
        <span className="font-numeric text-[30px] font-bold leading-none text-strong">{formatNumber(kpi.value)}</span>
        <span className="hidden sm:block">
          <Sparkline values={kpi.series} />
        </span>
      </span>
      <Delta value={kpi.value} previous={kpi.previous} days={days} />
      {selected && <span className="text-caption font-bold text-brand">معروض في الرسم أدناه</span>}
    </button>
  );
}

/* ───────────────────────────── activity feed ───────────────────────────── */

function RecentCard({ events }: { events: DashboardEvent[] }) {
  return (
    <Card className="flex min-w-0 flex-col gap-12">
      <h2 className="text-body font-bold text-strong">آخر النشاطات</h2>
      {events.length === 0 ? (
        <p className="rounded-buttons bg-canvas px-12 py-16 text-center text-caption text-mid-gray">لا يوجد نشاط من الطلاب بعد.</p>
      ) : (
        <ol className="flex flex-col">
          {events.slice(0, 7).map((e, i, all) => (
            <EventRow key={i} e={e} last={i === all.length - 1} />
          ))}
        </ol>
      )}
    </Card>
  );
}

function EventRow({ e, last }: { e: DashboardEvent; last: boolean }) {
  const meta = {
    signup: { icon: UserPlus, text: <>حساب جديد{e.what ? <span className="text-mid-gray"> · {e.what}</span> : null}</> },
    enroll: {
      icon: Layers,
      text: (
        <>
          فتح <span className="font-bold text-strong">«{e.what}»</span>
          {e.detail && <span className="text-mid-gray"> · {SOURCE_LABEL[e.detail] ?? e.detail}</span>}
        </>
      ),
    },
    exam: {
      icon: ClipboardCheck,
      text: (
        <>
          حل <span className="font-bold text-strong">«{e.what}»</span>
          {e.detail != null && (
            <span className="text-mid-gray">
              {" "}
              · <bdi className="font-numeric">{e.detail}%</bdi>
            </span>
          )}
        </>
      ),
    },
    question: {
      icon: MessageCircle,
      text: (
        <>
          سؤال حول <span className="font-bold text-strong">«{e.what}»</span>
        </>
      ),
    },
  }[e.type];
  const Icon = meta.icon;
  return (
    <li className="relative flex gap-12 pb-12">
      {!last && <span aria-hidden className="absolute start-[15px] top-[34px] bottom-0 w-px bg-fog" />}
      <span className="relative flex size-[32px] shrink-0 items-center justify-center rounded-full bg-purple-haze text-brand" aria-hidden>
        <Icon className="size-[15px]" />
      </span>
      <div className="min-w-0 flex-1 pt-[2px]">
        <div className="flex items-baseline justify-between gap-8">
          <span className="truncate text-body-sm font-bold text-strong">{e.who}</span>
          <time dateTime={e.at} title={formatDateTime(e.at)} className="shrink-0 text-caption text-mid-gray">
            {ago(e.at)}
          </time>
        </div>
        <p className="text-caption text-charcoal">{meta.text}</p>
      </div>
    </li>
  );
}

/* ───────────────────────────── ranked lists ───────────────────────────── */

function ListCard({ title, hint, icon: Icon, empty, children }: { title: string; hint: string; icon: typeof Users; empty: boolean; children: ReactNode }) {
  return (
    <Card className="flex h-full min-w-0 flex-col gap-12">
      <div className="flex items-start gap-10">
        <span className="flex size-[32px] shrink-0 items-center justify-center rounded-buttons bg-purple-haze text-brand" aria-hidden>
          <Icon className="size-[16px]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-body font-bold text-strong">{title}</h2>
          <p className="text-caption text-mid-gray">{hint}</p>
        </div>
      </div>
      {empty ? <p className="rounded-buttons bg-canvas px-12 py-16 text-center text-caption text-mid-gray">لا توجد بيانات في هذه الفترة.</p> : <ol className="flex flex-col divide-y divide-fog">{children}</ol>}
    </Card>
  );
}

function RankRow({ rank, title, sub, to, stats }: { rank: number; title: string; sub?: string | null; to?: string | null; stats: ReactNode }) {
  const name = to ? (
    <Link to={to} className="truncate text-body-sm font-bold text-strong hover:text-brand hover:underline">
      {title}
    </Link>
  ) : (
    <span className="truncate text-body-sm font-bold text-strong">{title}</span>
  );
  return (
    <li className="flex items-center gap-12 py-10">
      <span className={`flex size-[26px] shrink-0 items-center justify-center rounded-full font-numeric text-caption font-bold ${rank === 1 ? "bg-aubergine text-white" : "bg-fog text-charcoal"}`}>
        {rank}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        {name}
        {sub && <span className="truncate text-caption text-mid-gray">{sub}</span>}
      </div>
      <div className="shrink-0 text-end">{stats}</div>
    </li>
  );
}

function TopLecturesCard({ data }: { data: DashboardData }) {
  const { hasPermission } = useAuth();
  return (
    <ListCard title="الأكثر فتحًا" hint={`أكثر المحاضرات فتحًا في ${rangeText(data.days)}`} icon={Trophy} empty={!data.top_lectures.length}>
      {data.top_lectures.map((l, i) => (
        <RankRow
          key={l.id}
          rank={i + 1}
          title={l.name}
          sub={l.course_name}
          to={hasPermission("read:lecture:items") ? `/admin/courses/${l.course_id}/lectures/${l.id}` : null}
          stats={
            <>
              <p className="text-body-sm text-charcoal">
                <bdi className="font-numeric font-bold text-strong">{formatNumber(l.opened)}</bdi> طالب
              </p>
              {l.value > 0 && <p className="font-numeric text-caption font-bold text-money">{formatMoney(l.value)}</p>}
            </>
          }
        />
      ))}
    </ListCard>
  );
}

function TopVideosCard({ data }: { data: DashboardData }) {
  const { hasPermission } = useAuth();
  return (
    <ListCard title="الأكثر مشاهدة" hint="الفيديوهات حسب عدد مرات التشغيل" icon={Video} empty={!data.top_videos.length}>
      {data.top_videos.map((v, i) => (
        <RankRow
          key={v.id}
          rank={i + 1}
          title={v.title}
          sub={v.lecture_name}
          to={hasPermission("read:lecture:items") ? `/admin/courses/${v.course_id}/lectures/${v.lecture_id}` : null}
          stats={
            <>
              <p className="text-body-sm text-charcoal">
                <bdi className="font-numeric font-bold text-strong">{formatNumber(v.views)}</bdi> مشاهدة
              </p>
              <p className="text-caption text-mid-gray">
                <bdi className="font-numeric">{formatNumber(v.viewers)}</bdi> طالب · <bdi className="font-numeric">{formatNumber(v.completions)}</bdi> أكملوه
              </p>
            </>
          }
        />
      ))}
    </ListCard>
  );
}

function TopStudentsCard({ data }: { data: DashboardData }) {
  return (
    <ListCard title="أنشط الطلاب" hint="حسب المشاهدات والفيديوهات المكتملة والامتحانات" icon={GraduationCap} empty={!data.top_students.length}>
      {data.top_students.map((s, i) => (
        <RankRow
          key={s.id}
          rank={i + 1}
          title={s.name}
          sub={s.grade}
          stats={
            <>
              <p className="text-caption text-charcoal">
                <bdi className="font-numeric font-bold text-strong">{formatNumber(s.views)}</bdi> مشاهدة ·{" "}
                <bdi className="font-numeric font-bold text-strong">{formatNumber(s.attempts)}</bdi> امتحان
              </p>
              {s.avg_score != null && (
                <p className="text-caption text-mid-gray">
                  متوسط درجاته <bdi className="font-numeric">{pct(s.avg_score)}</bdi>
                </p>
              )}
            </>
          }
        />
      ))}
    </ListCard>
  );
}

/* ───────────────────────────── exams, codes, students, platform ───────────────────────────── */

function Meter({ value }: { value: number | null }) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className="h-[6px] w-full overflow-hidden rounded-pills bg-chart-rest" aria-hidden>
      <div className="h-full rounded-pills bg-chart-1" style={{ width: `${v}%` }} />
    </div>
  );
}

function ExamsCard({ data }: { data: DashboardData }) {
  const e = data.exams;
  const { hasPermission } = useAuth();
  return (
    <Card className="flex min-w-0 flex-col gap-16">
      <h2 className="text-body font-bold text-strong">الامتحانات في {rangeText(data.days)}</h2>
      <div className="grid grid-cols-3 gap-12">
        <MiniStat label="المحاولات المسلّمة" value={formatNumber(e.attempts)} />
        <MiniStat label="متوسط الدرجات" value={pct(e.avg_score)} meter={e.avg_score} />
        <MiniStat label="نسبة النجاح" value={pct(e.pass_rate)} meter={e.pass_rate} />
      </div>
      <div className="flex flex-col gap-8">
        <p className="text-body-sm font-bold text-strong">الامتحانات من الأقل درجات إلى الأعلى</p>
        {e.hardest.length === 0 ? (
          <p className="rounded-buttons bg-canvas px-12 py-16 text-center text-caption text-mid-gray">لم يحل أحد أي امتحان في هذه الفترة.</p>
        ) : (
          <ul className="flex flex-col gap-12">
            {e.hardest.map((x) => (
              <li key={x.id} className="flex flex-col gap-6">
                <div className="flex items-center justify-between gap-8 text-body-sm">
                  <span className="min-w-0 truncate">
                    {hasPermission("read:exams") ? (
                      <Link to={`/admin/courses/${x.course_id}/lectures/${x.lecture_id}/items/${x.id}/questions`} className="font-bold text-strong hover:text-brand hover:underline">
                        {x.name}
                      </Link>
                    ) : (
                      <span className="font-bold text-strong">{x.name}</span>
                    )}
                    <span className="text-caption text-mid-gray"> · {x.lecture_name}</span>
                  </span>
                  <span className="shrink-0 text-caption text-mid-gray">
                    <bdi className="font-numeric text-body-sm font-bold text-strong">{pct(x.avg_score)}</bdi> من{" "}
                    <bdi className="font-numeric">{formatNumber(x.attempts)}</bdi> محاولة
                  </span>
                </div>
                <Meter value={x.avg_score} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function MiniStat({ label, value, meter }: { label: string; value: string; meter?: number | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-6 rounded-buttons bg-canvas p-12">
      <span className="truncate text-caption text-mid-gray">{label}</span>
      <span className="font-numeric text-[22px] font-bold leading-none text-strong">{value}</span>
      {meter !== undefined && <Meter value={meter} />}
    </div>
  );
}

function CodesCard({ data }: { data: DashboardData }) {
  const t = data.totals;
  return (
    <Card className="flex min-w-0 flex-col gap-16">
      <div className="flex flex-wrap items-baseline justify-between gap-8">
        <h2 className="text-body font-bold text-strong">الأكواد</h2>
        <span className="text-caption text-mid-gray">
          <bdi className="font-numeric font-bold text-strong">{formatNumber(t.vouchers_total)}</bdi> كود تم توليده حتى اليوم
        </span>
      </div>
      {/* Used is the story (purple); what is left is context (gray). */}
      <SplitBar
        parts={data.vouchers_by_status}
        emptyText="لا توجد أكواد بعد"
        colors={data.vouchers_by_status.map((v) => (v.key === "used" ? "var(--color-chart-1)" : v.key === "unused" ? "var(--color-chart-rest)" : "var(--color-chart-2)"))}
      />
      {data.codes_by_grade.length > 0 && (
        <div className="flex flex-col gap-10">
          <p className="text-body-sm font-bold text-strong">المتاح والمستخدم في كل صف</p>
          <ul className="flex flex-col gap-10">
            {data.codes_by_grade.map((g) => {
              const total = g.used + g.unused || 1;
              return (
                <li key={g.grade} className="flex flex-col gap-6">
                  <div className="flex items-center justify-between gap-8 text-body-sm">
                    <span className="min-w-0 truncate text-charcoal">{g.grade}</span>
                    <span className="shrink-0 text-caption text-mid-gray">
                      <bdi className="font-numeric font-bold text-strong">{formatNumber(g.unused)}</bdi> متاح ·{" "}
                      <bdi className="font-numeric font-bold text-strong">{formatNumber(g.used)}</bdi> مستخدم
                    </span>
                  </div>
                  <div className="flex h-8 w-full gap-[2px] overflow-hidden rounded-pills" aria-hidden>
                    {g.used > 0 && <span className="h-full bg-chart-1" style={{ width: `${(g.used / total) * 100}%` }} />}
                    {g.unused > 0 && <span className="h-full flex-1 bg-chart-rest" />}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-10 border-t border-fog pt-16">
        <p className="text-body-sm font-bold text-strong">المحاضرات المفتوحة حاليًا حسب طريقة الفتح</p>
        <SplitBar parts={data.enrollments_by_source} emptyText="لا توجد محاضرات مفتوحة بعد" />
      </div>
    </Card>
  );
}

function StudentsCard({ data }: { data: DashboardData }) {
  return (
    <Card className="flex min-w-0 flex-col gap-16">
      <div className="flex flex-wrap items-baseline justify-between gap-8">
        <h2 className="text-body font-bold text-strong">الطلاب حسب الصف</h2>
        <span className="text-caption text-mid-gray">الحسابات المفعّلة فقط</span>
      </div>
      <BarList data={data.students_by_grade} emptyText="لا يوجد طلاب بعد" />
      <div className="flex flex-col gap-10 border-t border-fog pt-16">
        <p className="text-body-sm font-bold text-strong">طلاب وطالبات</p>
        <SplitBar parts={data.gender} emptyText="لا يوجد طلاب بعد" />
      </div>
    </Card>
  );
}

function PlatformCard({ data }: { data: DashboardData }) {
  const t = data.totals;
  const rows: { icon: typeof Users; label: string; value: number; note?: string }[] = [
    {
      icon: BookOpen,
      label: "كورسات مفعّلة",
      value: t.courses_online + t.courses_center,
      note: `${formatNumber(t.courses_online)} أونلاين · ${formatNumber(t.courses_center)} سنتر${t.courses_hidden ? ` · ${formatNumber(t.courses_hidden)} مخفي` : ""}`,
    },
    { icon: Layers, label: "محاضرات منشورة", value: t.lectures_active, note: t.lectures_hidden ? `${formatNumber(t.lectures_hidden)} مخفية` : undefined },
    { icon: Video, label: "فيديوهات", value: t.videos, note: t.video_seconds ? `${formatHours(t.video_seconds)} شرح` : undefined },
    { icon: ClipboardCheck, label: "امتحانات", value: t.exams, note: `${formatNumber(t.questions)} سؤال` },
    { icon: FileText, label: "ملفات", value: t.materials },
    { icon: Tag, label: "عروض مفعّلة", value: t.offers_active },
    { icon: GraduationCap, label: "صفوف", value: t.grades },
    { icon: Layers, label: "اشتراكات مفعّلة", value: t.enrollments_active, note: "محاضرة مفتوحة لطالب" },
    { icon: ShieldCheck, label: "فريق الإدارة", value: t.staff, note: "حسابات غير الطلاب" },
  ];
  return (
    <Card className="flex min-w-0 flex-col gap-16">
      <h2 className="text-body font-bold text-strong">محتوى المنصة</h2>
      <dl className="grid grid-cols-1 gap-x-16 gap-y-12 sm:grid-cols-2">
        {rows.map((r) => {
          const Icon = r.icon;
          return (
            <div key={r.label} className="flex items-center gap-10">
              <span className="flex size-[32px] shrink-0 items-center justify-center rounded-buttons bg-purple-haze text-brand" aria-hidden>
                <Icon className="size-[16px]" />
              </span>
              <div className="min-w-0">
                <dt className="text-caption text-mid-gray">{r.label}</dt>
                <dd className="text-body-sm text-charcoal">
                  <bdi className="font-numeric text-body font-bold text-strong">{formatNumber(r.value)}</bdi>
                  {r.note && <span className="text-caption text-mid-gray"> · {r.note}</span>}
                </dd>
              </div>
            </div>
          );
        })}
      </dl>
    </Card>
  );
}
