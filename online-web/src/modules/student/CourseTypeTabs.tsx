import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { MonitorPlay, School } from "@/components/icons";
import { formatNumber } from "@/lib/format";

export type CourseType = "center" | "online";

const TABS = [
  { id: "center", label: "السنتر", icon: School },
  { id: "online", label: "الأونلاين", icon: MonitorPlay },
] as const;

/**
 * السنتر / الأونلاين as folder tabs on an ink strip. The active tab is a
 * white piece that slides between the two; the panel below slides in from
 * the side the student moved to. The pick lives in the URL (?type=) so
 * coming back to the page lands on the same tab.
 */
export function CourseTypeTabs({
  counts,
  children,
}: {
  counts: Record<CourseType, number>;
  children: (type: CourseType) => ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const picked = params.get("type");
  const type: CourseType =
    picked === "center" || picked === "online" ? picked : counts.center === 0 && counts.online > 0 ? "online" : "center";
  const index = TABS.findIndex((t) => t.id === type);
  const prev = useRef(index);
  const dir = index === prev.current ? "none" : index > prev.current ? "next" : "back";
  prev.current = index;

  const pick = (id: CourseType) => {
    const next = new URLSearchParams(params);
    next.set("type", id);
    setParams(next, { replace: true });
  };
  const onKey = (e: KeyboardEvent) => {
    // RTL: the next tab sits to the left.
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = TABS[(index + (e.key === "ArrowLeft" ? 1 : -1) + TABS.length) % TABS.length];
    pick(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  };

  return (
    <div className="flex flex-col">
      <div className="flex justify-center">
        <div
          role="tablist"
          aria-label="نوع الكورسات"
          onKeyDown={onKey}
          className="relative grid w-full max-w-[560px] grid-cols-2 overflow-hidden rounded-t-[20px] bg-ink px-8 pt-8"
        >
          <span
            aria-hidden
            className="folder-tab-active absolute bottom-0 top-8 w-[calc(50%-8px)] rounded-t-[14px] bg-nav-active"
            style={{ insetInlineStart: 8, transform: `translateX(${index === 0 ? "0%" : "-100%"})` }}
          />
          {TABS.map((t) => {
            const on = t.id === type;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                id={`tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="type-panel"
                tabIndex={on ? 0 : -1}
                onClick={() => pick(t.id)}
                className={`relative z-10 flex items-center justify-center gap-8 rounded-t-[14px] px-12 py-12 text-body font-bold transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60 ${
                  on ? "text-nav-active-fg" : "text-on-ink/75 hover:text-white"
                }`}
              >
                <Icon className="size-[18px]" aria-hidden />
                {t.label}
                <span
                  className={`rounded-pills px-8 py-[1px] font-numeric text-caption transition-colors duration-300 ${
                    on ? "bg-nav-active-fg/12 text-nav-active-fg" : "bg-white/10 text-on-ink/80"
                  }`}
                >
                  {formatNumber(counts[t.id])}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {/* A strip in the active tab's colour under the tabs so the active piece has somewhere to land. */}
      <div aria-hidden className="mx-auto h-[3px] w-full max-w-[560px] bg-nav-active" />

      <div
        id="type-panel"
        role="tabpanel"
        aria-labelledby={`tab-${type}`}
        key={type}
        className={`flex flex-col gap-20 pt-16 ${dir === "next" ? "animate-tab-next" : dir === "back" ? "animate-tab-back" : ""}`}
      >
        {children(type)}
      </div>
    </div>
  );
}
