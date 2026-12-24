import { useEffect, useState } from "react";
import {
  BarChart3, Bell, BookOpen, Check, ClipboardCheck, FileQuestion, FileText, Lock,
  MessageCircle, PlayCircle, Tag, Timer, Trophy, Video,
} from "@/components/icons";

/* Replicas of the platform's real screens, with sample content. */

/** A faithful replica of the real exam screen (timer, progress, choices). */
export function ExamPreview() {
  const [left, setLeft] = useState(12 * 60 + 40);
  const [picked, setPicked] = useState<number | null>(1);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(
      () => setLeft((s) => (s > 0 ? s - 1 : 12 * 60 + 40)),
      1000,
    );
    return () => clearInterval(t);
  }, []);
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const choices = ["الشمسُ", "ساطعةٌ", "الجملة كلها"];

  return (
    <figure className="relative w-full pb-[3.25rem]">
      <div className="rounded-cards bg-pure-white p-16 text-start shadow-card sm:p-20">
        <div className="flex items-center justify-between gap-12 border-b border-fog pb-12">
          <p className="text-caption font-bold text-strong">
            أجبت عن{" "}
            <bdi dir="ltr" className="font-numeric">
              3 / 10
            </bdi>
          </p>
          <span className="flex items-center gap-6 rounded-pills bg-purple-haze px-10 py-4 font-numeric text-caption font-bold text-brand">
            <Timer className="size-[14px]" />
            <bdi dir="ltr">
              {mm}:{ss}
            </bdi>
          </span>
        </div>
        <div className="mt-10 h-[5px] w-full overflow-hidden rounded-full bg-fog">
          <div
            className="h-full w-[30%] rounded-full bg-aubergine"
          />
        </div>
        <p className="mt-16 flex gap-8 text-body-sm font-semibold text-strong">
          <span className="flex size-[24px] shrink-0 items-center justify-center rounded-[7px] bg-purple-haze font-numeric text-[12px] font-bold text-brand">
            4
          </span>
          أين الخبر في جملة: الشمسُ ساطعةٌ؟
        </p>
        <ul className="mt-12 flex flex-col gap-8">
          {choices.map((c, i) => (
            <li key={c} data-item>
              <button
                type="button"
                onClick={() => setPicked(i)}
                className={`flex w-full items-center gap-10 rounded-buttons border px-12 py-10 text-start text-body-sm transition ${
                  picked === i
                    ? "border-aubergine bg-purple-haze font-semibold text-strong"
                    : "border-fog text-charcoal hover:bg-purple-haze"
                }`}
              >
                <span
                  className={`flex size-[16px] shrink-0 items-center justify-center rounded-pills border-2 ${picked === i ? "border-aubergine" : "border-steel"}`}
                >
                  {picked === i && (
                    <span className="size-[6px] rounded-pills bg-aubergine" />
                  )}
                </span>
                {c}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {/* Result chip, same component language as the real result screen */}
      <div
        className="absolute bottom-0 start-20 flex items-center gap-10 rounded-cards bg-pure-white px-12 py-10 shadow-pop"
      >
        <span className="flex size-[36px] items-center justify-center rounded-pills bg-success-soft text-success-fg">
          <Trophy className="size-[18px]" />
        </span>
        <div className="leading-tight">
          <p className="text-[11px] text-mid-gray">تصحيح تلقائي</p>
          <p className="text-caption font-bold text-strong">
            درجتك محسوبة لحظة التسليم
          </p>
        </div>
      </div>
      <figcaption className="sr-only">
        مثال توضيحي لشاشة الامتحان داخل المنصة
      </figcaption>
    </figure>
  );
}
export function LecturePreview() {
  const items: { t: string; kind: "video" | "exam" | "file"; state: "done" | "open" | "held" }[] = [
    { t: "مقدمة المحاضرة", kind: "video", state: "done" },
    { t: "الفاعل وعلامات رفعه", kind: "video", state: "open" },
    { t: "امتحان على الفاعل", kind: "exam", state: "open" },
    { t: "تدريبات بعد الامتحان", kind: "video", state: "held" },
  ];
  const ICON = { video: Video, exam: FileQuestion, file: FileText };
  return (
    <div className="rounded-cards border border-fog bg-pure-white p-16 shadow-card sm:p-20">
      <div className="mb-12 flex items-center justify-between gap-8">
        <p className="text-body-sm font-bold text-strong">محتوى المحاضرة</p>
        <span className="rounded-badges bg-purple-haze px-10 py-4 text-caption font-semibold text-brand">
          مفعّلة
        </span>
      </div>
      <ul className="flex flex-col gap-8">
        {items.map((it) => {
          const Icon = ICON[it.kind];
          const held = it.state === "held";
          return (
            <li
              key={it.t}
              data-item
              className={`flex items-center gap-10 rounded-buttons border px-10 py-8 ${held ? "border-fog bg-canvas/60" : "border-accent-line"}`}
            >
              <span
                className={`flex size-[32px] shrink-0 items-center justify-center rounded-buttons ${held ? "bg-fog text-steel" : "bg-purple-haze text-brand"}`}
              >
                <Icon className="size-[16px]" />
              </span>
              <span
                className={`min-w-0 flex-1 text-caption font-semibold ${held ? "text-mid-gray" : "text-strong"}`}
              >
                {it.t}
                {held && <span className="block text-[11px] font-normal">يفتح بعد الامتحان</span>}
              </span>
              {it.state === "done" ? (
                <span className="inline-flex items-center gap-4 rounded-badges bg-success-soft px-8 py-4 text-[11px] font-bold text-success-fg">
                  <Check className="size-[12px]" />
                  مكتمل
                </span>
              ) : held ? (
                <Lock className="size-[16px] text-steel" />
              ) : (
                <span className="inline-flex items-center gap-4 rounded-buttons bg-aubergine px-10 py-6 text-[12px] font-bold text-white">
                  <PlayCircle className="size-[14px]" />
                  {it.kind === "exam" ? "ابدأ" : "تشغيل"}
                </span>
              )}
            </li>
          );
        })}
        <li data-item className="flex items-center gap-10 rounded-buttons border border-dashed border-fog px-10 py-8">
          <span className="flex size-[32px] shrink-0 items-center justify-center rounded-buttons bg-gold-soft text-gold-fg">
            <FileText className="size-[16px]" />
          </span>
          <span className="min-w-0 flex-1 text-caption font-semibold text-strong">ملخص المحاضرة</span>
          <span className="text-[11px] font-bold text-brand">تنزيل</span>
        </li>
      </ul>
    </div>
  );
}
export function StatsPreview() {
  const rows = [
    { name: "امتحان الفاعل", score: "90%", ok: true },
    { name: "امتحان المبتدأ والخبر", score: "70%", ok: true },
  ];
  return (
    <div className="flex flex-col gap-12">
      <div className="grid grid-cols-3 gap-8">
        {[
          { icon: ClipboardCheck, n: "6", l: "امتحانات" },
          { icon: PlayCircle, n: "14", l: "فيديوهات" },
          { icon: BarChart3, n: "82%", l: "المتوسط" },
        ].map((s) => (
          <div
            key={s.l}
            className="flex flex-col items-center gap-4 rounded-cards border border-fog bg-pure-white p-12 shadow-card"
          >
            <s.icon className="size-[18px] text-brand" />
            <bdi
              dir="ltr"
              data-count
              className="font-numeric text-body font-bold text-strong"
            >
              {s.n}
            </bdi>
            <span className="text-[11px] text-mid-gray">{s.l}</span>
          </div>
        ))}
      </div>
      <ul className="overflow-hidden rounded-cards border border-fog bg-pure-white shadow-card">
        {rows.map((r) => (
          <li
            key={r.name}
            data-item
            className="flex items-center gap-10 border-b border-fog px-16 py-12 last:border-0"
          >
            <span className="min-w-0 flex-1 text-caption font-semibold text-strong">
              {r.name}
            </span>
            <span className="rounded-badges bg-success-soft px-8 py-4 text-[11px] font-semibold text-success-fg">
              ناجح
            </span>
            <bdi
              dir="ltr"
              className="font-numeric text-body-sm font-bold text-strong"
            >
              {r.score}
            </bdi>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BellPreview() {
  const rows = [
    { icon: MessageCircle, head: "ردّ المدرس على سؤالك", sub: "في «الفاعل وعلامات رفعه»", at: "منذ 5 دقائق", fresh: true },
    { icon: Video, head: "فيديو جديد: «تدريبات على المبتدأ»", sub: "في محاضرة المبتدأ والخبر", at: "منذ ساعة", fresh: true },
    { icon: Tag, head: "عرض جديد: «باقة الترم الأول»", sub: "كل محاضرات العرض بسعر واحد", at: "أمس", fresh: false },
    { icon: BookOpen, head: "محاضرة جديدة: «كان وأخواتها»", sub: "في كورس النحو", at: "أمس", fresh: false },
  ];
  return (
    <div className="overflow-hidden rounded-cards border border-fog bg-pure-white shadow-card">
      <div className="flex items-center justify-between gap-8 border-b border-fog px-16 py-12">
        <p className="flex items-center gap-8 text-body-sm font-bold text-strong">
          <Bell className="size-[16px] text-brand" />
          الإشعارات
        </p>
        <span className="rounded-pills bg-aubergine px-8 py-[2px] font-numeric text-[11px] font-bold text-white">2</span>
      </div>
      <ul className="flex flex-col gap-[2px] p-6">
        {rows.map((r) => (
          <li
            key={r.head}
            data-item
            className={`flex items-start gap-10 rounded-[12px] px-10 py-10 ${r.fresh ? "bg-purple-haze/50" : ""}`}
          >
            <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-purple-haze text-brand">
              <r.icon className="size-[16px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-caption font-bold text-strong">{r.head}</span>
              <span className="block text-[11px] text-charcoal">{r.sub}</span>
              <span className="mt-[2px] block text-[11px] text-mid-gray">{r.at}</span>
            </span>
            {r.fresh && <span className="mt-[6px] size-[8px] shrink-0 rounded-full bg-aubergine" />}
          </li>
        ))}
      </ul>
    </div>
  );
}
