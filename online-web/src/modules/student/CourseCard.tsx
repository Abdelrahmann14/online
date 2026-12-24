import { Link } from "react-router-dom";
import { BookOpen, ChevronLeft, Clock, Layers, MonitorPlay, School, Wallet } from "@/components/icons";
import { formatHours, formatMoney, formatNumber } from "@/lib/format";
import { courseImageUrl, type CatalogCourse } from "./catalog";

/**
 * Course card: cover (grade and type ride on it), name, one line of what
 * it is, how many lectures / hours, and the first lecture names as a plain
 * list. Price and the way in share the footer.
 * The whole card is the link; the pill is its visible handle.
 */
export function CourseCard({ course: c }: { course: CatalogCourse }) {
  const img = courseImageUrl(c.id, c.image_version);
  const free = c.total_price <= 0;
  const names = c.lecture_names ?? [];
  const more = c.lecture_count - names.length;
  return (
    <Link
      to={`/user/courses/${c.id}`}
      className="group @container flex h-full flex-col rounded-[22px] border border-fog bg-pure-white p-10 shadow-card transition duration-200 hover:border-accent-line hover:shadow-pop focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50"
    >
      <div className="relative overflow-hidden rounded-[16px]">
        <CourseCover src={img} name={c.name} className="aspect-square w-full transition duration-500 group-hover:scale-[1.03]" />
        <div className="absolute inset-x-10 top-10 flex items-start justify-between gap-8">
          {c.grade_label ? <span className={COVER_CHIP}>{c.grade_label}</span> : <span />}
          <span className={`${COVER_CHIP} inline-flex items-center gap-4`}>
            {c.type === "center" ? <School className="size-[12px]" aria-hidden /> : <MonitorPlay className="size-[12px]" aria-hidden />}
            {c.type === "center" ? "سنتر" : "أونلاين"}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col px-8 pt-16">
        <h2 className="line-clamp-2 text-[20px] font-extrabold leading-snug text-strong">{c.name}</h2>
        {c.description && <p className="mt-6 line-clamp-2 text-body-sm leading-relaxed text-mid-gray">{c.description}</p>}

        <section aria-label="محاضرات الكورس" className="mt-16 flex flex-1 flex-col">
          <p className="flex items-center gap-6 text-caption font-semibold text-mid-gray">
            <Layers className="size-[14px] shrink-0 text-brand" aria-hidden />
            <span className="font-numeric">{formatNumber(c.lecture_count)}</span> محاضرة
            {c.total_seconds > 0 && (
              <>
                <span aria-hidden>·</span>
                <Clock className="size-[14px] shrink-0 text-brand" aria-hidden />
                <span className="font-numeric">{formatHours(c.total_seconds)}</span>
              </>
            )}
          </p>
          {names.length > 0 && (
            <ul className="mt-10 flex flex-col gap-6">
              {names.map((n, i) => (
                <li key={i} className="flex items-center gap-8 text-body-sm">
                  <span aria-hidden className="size-[6px] shrink-0 rounded-pills bg-brand/60" />
                  <span className="min-w-0 truncate text-charcoal">{n}</span>
                </li>
              ))}
              {more > 0 && (
                <li className="ps-[14px] text-caption font-semibold text-brand">
                  و{formatNumber(more)} {more === 1 ? "محاضرة أخرى" : "محاضرات أخرى"}
                </li>
              )}
            </ul>
          )}
        </section>
      </div>

      <div className="mt-16 flex flex-col gap-10 rounded-[14px] bg-canvas px-12 py-10 @[19rem]:flex-row @[19rem]:items-center @[19rem]:justify-between">
        <div className="min-w-0 leading-none">
          {free ? (
            <p className="text-[22px] font-extrabold text-money">مجاني</p>
          ) : (
            <p className="flex items-baseline gap-4 text-money">
              <span className="font-numeric text-[24px] font-extrabold">
                {c.total_price.toLocaleString("en-US", { maximumFractionDigits: 2 })}
              </span>
              <span className="text-caption font-bold">جنيه</span>
            </p>
          )}
          {!free && <p className="mt-4 text-[11px] text-mid-gray">سعر كل المحاضرات</p>}
        </div>
        <span className="inline-flex shrink-0 items-center justify-center gap-6 rounded-pills bg-aubergine px-16 py-10 text-body-sm font-bold text-white shadow-subtle-2 transition group-hover:bg-plum-shadow">
          ادخل الكورس
          <ChevronLeft className="size-[16px] transition group-hover:-translate-x-[2px]" />
        </span>
      </div>
    </Link>
  );
}

const COVER_CHIP = "rounded-pills bg-ink/70 px-10 py-4 text-[11px] font-bold text-white backdrop-blur-sm";

/** Lectures · total hours · total price, one row. */
export function CourseStats({
  lectures,
  seconds,
  price,
  className = "",
}: {
  lectures: number;
  seconds: number;
  price: number;
  className?: string;
}) {
  // Filled with the button purple (user's pick); money stays gold on it.
  const cell = "flex min-w-0 flex-col items-center gap-4 text-center";
  const value = "font-numeric text-body font-bold text-white";
  const money = "font-numeric text-body font-bold text-[#ecb22e]";
  const label = "flex items-center gap-4 text-[12px] text-white/75";
  return (
    <dl className={`grid grid-cols-3 divide-x divide-x-reverse divide-white/20 bg-aubergine shadow-subtle-2 ${className}`}>
      <div className={cell}>
        <dt className={label}>
          <Layers className="size-[12px]" aria-hidden />
          المحاضرات
        </dt>
        <dd className={value}>{formatNumber(lectures)}</dd>
      </div>
      <div className={cell}>
        <dt className={label}>
          <Clock className="size-[12px]" aria-hidden />
          المدة
        </dt>
        <dd className={value}>{formatHours(seconds)}</dd>
      </div>
      <div className={cell}>
        <dt className={label}>
          <Wallet className="size-[12px]" aria-hidden />
          السعر
        </dt>
        <dd className={money}>{price > 0 ? formatMoney(price) : "مجاني"}</dd>
      </div>
    </dl>
  );
}

/** Cover image, or a branded placeholder when the course has none: the
 *  course's first letter, outlined in gold (same mark as the sign-in panel). */
export function CourseCover({ src, name, className = "" }: { src: string | null; name?: string; className?: string }) {
  const letter = name?.trim()?.[0];
  return src ? (
    <img src={src} alt="" loading="lazy" className={`bg-canvas object-cover ${className}`} />
  ) : (
    <div
      aria-hidden
      className={`cover-fallback relative isolate flex items-center justify-center overflow-hidden text-white/70 ${className}`}
    >
      {letter ? (
        <span
          className="select-none text-[9rem] font-extrabold leading-none text-transparent opacity-60"
          style={{ WebkitTextStroke: "2px var(--color-gold)" }}
        >
          {letter}
        </span>
      ) : (
        <BookOpen className="size-[40px]" />
      )}
    </div>
  );
}
