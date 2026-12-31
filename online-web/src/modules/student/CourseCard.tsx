import { Link } from "react-router-dom";
import { BookOpen, CircleCheck, Clock, Layers, MonitorPlay, School, Wallet } from "@/components/icons";
import { formatHours, formatLectures, formatMoney, formatNumber } from "@/lib/format";
import { courseImageUrl, type CatalogCourse } from "./catalog";

/**
 * Course card: cover, name, size, short description, then two actions.
 * «ادخل إلى الكورس» goes straight in (its hit area is the whole card);
 * «عرض محتوى الكورس» lists the lectures in a dialog without leaving the page.
 *
 * The cover is a 16:9 video thumbnail, shown whole: edge to edge on top of the
 * card, with nothing laid over it. `wide` puts it beside the text from `sm` up:
 * for a page that only has one or two courses to show.
 *
 * Once the student opened one of its lectures, the bottom line shows how many
 * instead of the full price.
 */
export function CourseCard({
  course: c,
  onShowContent,
  wide = false,
  showType = false,
}: {
  course: CatalogCourse;
  onShowContent: () => void;
  wide?: boolean;
  /** Name the type (when no tab above says it). */
  showType?: boolean;
}) {
  const TypeIcon = c.type === "center" ? School : MonitorPlay;
  const typeLabel = c.type === "center" ? "سنتر" : "أونلاين";
  const action =
    "inline-flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap rounded-pills px-12 text-body-sm font-semibold max-sm:px-8 max-sm:text-caption transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50";
  return (
    <article
      className={`group relative grid h-full grid-cols-1 overflow-hidden rounded-[22px] border border-fog bg-pure-white shadow-card transition duration-200 hover:border-accent-line hover:shadow-pop ${
        wide ? "sm:grid-cols-2 sm:grid-rows-[1fr_auto]" : "grid-rows-[auto_1fr_auto]"
      }`}
    >
      <CourseCover
        src={courseImageUrl(c.id, c.image_version)}
        name={c.name}
        className={`aspect-video w-full ${wide ? "sm:row-span-2 sm:m-12 sm:w-auto sm:self-center sm:rounded-[14px]" : ""}`}
      />

      <div className={`flex min-w-0 flex-col px-16 pt-16 ${wide ? "sm:px-24 sm:pt-20" : ""}`}>
        <h2
          className={`line-clamp-2 text-title font-bold leading-snug text-strong ${wide ? "sm:text-subheading" : ""}`}
        >
          {c.name}
        </h2>
        <p className="mt-8 flex flex-wrap items-center gap-x-12 gap-y-4 text-caption font-semibold text-mid-gray">
          <span className="inline-flex items-center gap-6">
            <Layers className="size-[14px] shrink-0 text-brand" aria-hidden />
            {formatLectures(c.lecture_count)}
          </span>
          {c.total_seconds > 0 && (
            <span className="inline-flex items-center gap-6">
              <Clock className="size-[14px] shrink-0 text-brand" aria-hidden />
              {formatHours(c.total_seconds)}
            </span>
          )}
          {showType && (
            <span className="inline-flex items-center gap-6">
              <TypeIcon className="size-[14px] shrink-0 text-brand" aria-hidden />
              {typeLabel}
            </span>
          )}
        </p>
        {c.description && (
          <p
            className={`mt-12 line-clamp-3 text-body-sm leading-relaxed text-mid-gray ${wide ? "max-w-[40rem]" : ""}`}
          >
            {c.description}
          </p>
        )}
      </div>

      <div className={`@container px-12 pb-12 pt-16 ${wide ? "sm:col-start-2 sm:px-20 sm:pb-16" : ""}`}>
        <div className="flex flex-col gap-8 @[17.5rem]:flex-row">
          <Link
            to={`/user/courses/${c.id}`}
            className={`${action} bg-aubergine text-white shadow-subtle-2 after:absolute after:inset-0 after:rounded-[22px] after:content-[''] hover:bg-plum-shadow`}
          >
            ادخل إلى الكورس
            <span className="sr-only">: {c.name}</span>
          </Link>
          {/* Above the link's card-wide hit area. */}
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onShowContent}
            className={`${action} relative z-10 border border-accent-line bg-purple-haze text-brand hover:shadow-subtle-2`}
          >
            عرض محتوى الكورس
            <span className="sr-only">: {c.name}</span>
          </button>
        </div>
        <div className="mt-12 flex min-h-[44px] items-center border-t border-fog px-4 pt-10">
          {c.owned_count > 0 ? <Opened owned={c.owned_count} total={c.lecture_count} /> : <Price amount={c.total_price} />}
        </div>
      </div>
    </article>
  );
}

/** "300 جنيه  سعر كل المحاضرات" on one line. */
export function Price({ amount }: { amount: number }) {
  if (amount <= 0) return <p className="text-title font-bold leading-none text-money">مجاني</p>;
  return (
    <p className="flex flex-wrap items-baseline gap-x-8 gap-y-4 leading-none">
      <span className="flex items-baseline gap-4 text-money">
        <span className="font-numeric text-subheading font-bold">
          {amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}
        </span>
        <span className="text-caption font-semibold">جنيه</span>
      </span>
      <span className="text-caption text-mid-gray">سعر كل المحاضرات</span>
    </p>
  );
}

/** How much of the course is already open to the student. */
function Opened({ owned, total }: { owned: number; total: number }) {
  const all = owned >= total;
  return (
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-6 whitespace-nowrap text-caption font-semibold text-strong">
        {all && <CircleCheck className="size-[16px] shrink-0 text-brand" aria-hidden />}
        {all ? (
          "كل المحاضرات مفتوحة"
        ) : (
          <>
            مفتوح لك{" "}
            <bdi dir="ltr" className="font-numeric">
              {formatNumber(owned)} / {formatNumber(total)}
            </bdi>
          </>
        )}
      </p>
      <span aria-hidden className="mt-8 block h-[6px] overflow-hidden rounded-pills bg-fog">
        <span className="block h-full rounded-pills bg-chart-1" style={{ width: `${Math.min(100, (owned / total) * 100)}%` }} />
      </span>
    </div>
  );
}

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
  // Filled with the button purple (user's pick); money stays gold on it. The
  // light theme's purple in both: on the dark theme's own the gold is too faint.
  const cell = "flex min-w-0 flex-col items-center gap-4 text-center";
  const value = "font-numeric text-body font-bold text-white";
  const money = "font-numeric text-body font-bold text-money-ink";
  const label = "flex items-center gap-4 text-eyebrow text-white/80";
  return (
    <dl className={`grid grid-cols-3 divide-x divide-x-reverse divide-white/20 bg-[#611f69] shadow-subtle-2 ${className}`}>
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
 *  course's first letter (after "ال"), outlined in gold (same mark as the sign-in panel). */
export function CourseCover({ src, name, className = "" }: { src: string | null; name?: string; className?: string }) {
  const letter = name?.trim().replace(/^ال(?=\S)/, "")[0];
  return src ? (
    <img src={src} alt="" loading="lazy" className={`bg-canvas object-cover ${className}`} />
  ) : (
    <div
      aria-hidden
      className={`cover-fallback @container relative isolate flex items-center justify-center overflow-hidden text-white/70 ${className}`}
    >
      {letter ? (
        <span
          className="select-none text-[34cqi] font-bold leading-none text-transparent opacity-60"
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
