import { Link } from "react-router-dom";
import { site } from "@/config/site";

/** The one brand lockup (teacher's face logo, or the gold initial, + name), reused by every shell and page. */
export function BrandMark({
  tone = "dark",
  size = "md",
  to,
}: {
  /** "dark" = on plum chrome (white name), "light" = on canvas/white (ink name). */
  tone?: "dark" | "light";
  /** "xl" = the big mark above the auth form on phones/tablets. */
  size?: "md" | "lg" | "xl";
  to?: string;
}) {
  const box = size !== "md" ? "size-[40px] text-body" : "size-9 text-body-sm";
  const name = size !== "md" ? "text-subheading" : "text-body";
  // With the teacher's face logo: the face alone (no plate, no name text).
  const content = site.hubImage ? (
    <span className="flex items-center">
      <img
        src={site.hubImage}
        alt=""
        aria-hidden
        className={`${size === "xl" ? "size-[96px] sm:size-[120px]" : size === "lg" ? "size-[52px]" : "size-[44px]"} shrink-0 object-contain`}
      />
      <span className="sr-only">{site.name}</span>
    </span>
  ) : (
    <span className="flex items-center gap-10">
      <span
        className={`flex ${box} shrink-0 items-center justify-center rounded-cards bg-gold font-extrabold text-ink`}
        aria-hidden
      >
        {site.initial}
      </span>
      <span
        className={`${name} font-bold ${tone === "dark" ? "text-white" : "text-strong"}`}
      >
        {site.name}
      </span>
    </span>
  );
  return to ? (
    <Link
      to={to}
      className="w-fit rounded-buttons"
      aria-label={`${site.name}، الصفحة الرئيسية`}
    >
      {content}
    </Link>
  ) : (
    content
  );
}
