// Dependency-free SVG/CSS charts, RTL-safe. Marks use the chart tokens
// (--color-chart-1/2/rest: one purple ramp + context gray, no blue/green),
// text always uses text tokens, never the mark color.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { formatNumber } from "@/lib/format";

export type Slice = { key: string; label: string; value: number };

const PALETTE = ["var(--color-chart-1)", "var(--color-chart-2)", "var(--color-chart-rest)"];

/** A part's share in whole percents, never "0%" for something or "100%" beside something else. */
function share(value: number, total: number): string {
  const p = (value / total) * 100;
  if (value > 0 && p < 1) return "<1%";
  if (value < total && p > 99) return ">99%";
  return `${Math.round(p)}%`;
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-buttons bg-canvas px-12 py-16 text-center text-caption text-mid-gray">{text}</p>;
}

/** Live width of an element (layout px), 0 until measured. */
function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setW(el.clientWidth);
    });
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/** Horizontal bar list, one hue; bars scaled to the largest value, value at the tip. */
export function BarList({
  data,
  emptyText = "لا توجد بيانات بعد",
  format = formatNumber,
}: {
  data: Slice[];
  emptyText?: string;
  format?: (n: number) => string;
}) {
  if (!data.length) return <Empty text={emptyText} />;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <ul className="flex flex-col gap-12">
      {data.map((d) => (
        <li key={d.key} className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-8 text-body-sm">
            <span className="min-w-0 truncate text-charcoal">{d.label}</span>
            <span className="shrink-0 font-numeric font-semibold text-strong">{format(d.value)}</span>
          </div>
          <div className="h-8 w-full overflow-hidden rounded-pills bg-chart-rest">
            <div
              className="h-full rounded-pills bg-chart-1 transition-[width] duration-700 motion-reduce:transition-none"
              style={{ width: d.value > 0 ? `${Math.max(2, (d.value / max) * 100)}%` : 0 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Part-to-whole as one horizontal bar of segments (2px surface gap between
 * them) with a legend carrying each part's count and share.
 */
export function SplitBar({
  parts,
  emptyText = "لا توجد بيانات بعد",
  colors = PALETTE,
}: {
  parts: Slice[];
  emptyText?: string;
  colors?: string[];
}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <Empty text={emptyText} />;
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="flex flex-col gap-12">
      <div className="flex h-[14px] w-full gap-[2px] overflow-hidden rounded-pills" role="img" aria-label={shown.map((p) => `${p.label} ${p.value}`).join("، ")}>
        {shown.map((p) => (
          <span
            key={p.key}
            title={`${p.label}: ${formatNumber(p.value)}`}
            className="h-full min-w-[3px] first:rounded-s-pills last:rounded-e-pills"
            style={{ width: `${(p.value / total) * 100}%`, background: colors[parts.indexOf(p) % colors.length] }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-20 gap-y-8">
        {parts.map((p, i) => (
          <li key={p.key} className="flex items-center gap-6 text-body-sm text-charcoal">
            <span className="size-[10px] shrink-0 rounded-[3px]" style={{ background: colors[i % colors.length] }} aria-hidden />
            {p.label}
            <span className="font-numeric font-semibold text-strong">{formatNumber(p.value)}</span>
            <bdi dir="ltr" className="font-numeric text-caption text-mid-gray">{share(p.value, total)}</bdi>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Tiny trend line for a stat tile. RTL: time runs right to left, so the
 * newest day sits at the left end (marked with a dot).
 */
export function Sparkline({ values, width = 96, height = 32 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const max = Math.max(...values, 1);
  const pad = 4;
  const step = (width - pad * 2) / (values.length - 1);
  const pts = values.map((v, i) => [width - pad - i * step, height - pad - (v / max) * (height - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${height - pad} L${pts[0][0].toFixed(1)} ${height - pad} Z`;
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0 overflow-visible" aria-hidden>
      <path d={area} fill="var(--color-chart-1)" opacity="0.1" />
      <path d={line} fill="none" stroke="var(--color-chart-1)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r="4" fill="var(--color-chart-1)" stroke="var(--color-pure-white)" strokeWidth="2" />
    </svg>
  );
}

/** Round step for axis ticks: 1, 2, 5 × 10^k. */
function niceStep(x: number): number {
  if (x <= 1) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

// The days come from the server as dates: read and written in UTC, so no
// device's time zone (or its change to summer time at midnight) moves them.
const dayText = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { ...options, timeZone: "UTC" });
  return (iso: string) => format.format(new Date(`${iso}T00:00:00Z`));
};
const shortDay = dayText({ day: "numeric", month: "short" });
const longDay = dayText({ weekday: "long", day: "numeric", month: "long" });

/**
 * One value per day as columns. RTL: the oldest day is on the right and the
 * newest on the left. Hover, touch or arrow keys show the exact day and value
 * (keys also say it to a screen reader); a hidden table carries every value.
 */
export function ColumnChart({
  values,
  dates,
  label,
  format = formatNumber,
  height = 220,
}: {
  values: number[];
  /** ISO days (yyyy-mm-dd), same length as values, oldest first. */
  dates: string[];
  label: string;
  format?: (n: number) => string;
  height?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(wrapRef);
  const [hover, setHover] = useState<number | null>(null);
  const [byKeys, setByKeys] = useState(false);

  const n = values.length;
  const top = 10;
  const bottom = 26;
  const plotH = height - top - bottom;
  const step = niceStep(Math.max(...values, 0) / 2);
  const max = step * 2;
  // Room for the widest number on the axis: "1,000,000" is twice "2,000".
  const axisW = Math.max(44, format(max).length * 7.5 + 10);
  const plotW = Math.max(0, width - axisW);
  const band = n ? plotW / n : 0;
  const barW = Math.min(24, Math.max(2, band * 0.62));
  const centerX = (i: number) => plotW - (i + 0.5) * band;
  const yOf = (v: number) => top + plotH - (v / max) * plotH;
  const base = top + plotH;

  // About one day label per 96px (the one at the edge starts there), counted back from the newest day.
  const fit = Math.max(2, Math.floor(plotW / 96));
  const every = n <= fit ? 1 : Math.ceil(n / fit);
  const labelIdx = Array.from({ length: n }, (_, i) => i).filter((i) => (n - 1 - i) % every === 0);

  function pick(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * width;
    setByKeys(false);
    if (x > plotW || band <= 0) return setHover(null);
    setHover(Math.min(n - 1, Math.max(0, Math.floor((plotW - x) / band))));
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (n === 0) return;
    // The first arrow shows the newest day. RTL: right goes back in time, left goes forward.
    const cur = hover ?? n;
    const next =
      e.key === "ArrowRight" ? cur - 1 : e.key === "ArrowLeft" ? cur + 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (next == null) return;
    e.preventDefault();
    setByKeys(true);
    setHover(Math.min(n - 1, Math.max(0, next)));
  }

  const tipLeft = hover == null ? 0 : (centerX(hover) / Math.max(width, 1)) * 100;

  return (
    <div
      ref={wrapRef}
      className="relative w-full rounded-buttons focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40"
      style={{ height }}
      tabIndex={0}
      role="group"
      aria-label={`${label}: رسم بياني يومي، استخدم الأسهم للتنقل بين الأيام`}
      onKeyDown={onKey}
      onBlur={() => setHover(null)}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="block touch-pan-y"
          style={{ direction: "ltr" }}
          onPointerMove={pick}
          onPointerDown={pick}
          // Lifting the finger "leaves" too: a tapped day stays until the next tap.
          onPointerLeave={(e) => e.pointerType !== "touch" && setHover(null)}
          onPointerCancel={() => setHover(null)}
          aria-hidden
        >
          {[0, step, max].map((t) => (
            <g key={t}>
              <line x1={0} x2={plotW} y1={yOf(t)} y2={yOf(t)} stroke="var(--color-fog)" strokeWidth="1" />
              <text x={width} y={yOf(t)} dy="0.35em" textAnchor="end" fontSize="12" fill="var(--color-mid-gray)" className="font-numeric">
                {format(t)}
              </text>
            </g>
          ))}
          {hover != null && <rect x={centerX(hover) - band / 2} y={top} width={band} height={plotH} fill="var(--color-purple-haze)" opacity="0.7" />}
          {values.map((v, i) => {
            if (v <= 0) return null;
            const x0 = centerX(i) - barW / 2;
            const x1 = x0 + barW;
            const y = yOf(v);
            const r = Math.min(4, barW / 2, base - y);
            return (
              <path
                key={i}
                d={`M${x0} ${base} V${y + r} Q${x0} ${y} ${x0 + r} ${y} H${x1 - r} Q${x1} ${y} ${x1} ${y + r} V${base} Z`}
                fill="var(--color-chart-1)"
                opacity={hover == null || hover === i ? 1 : 0.55}
              />
            );
          })}
          {labelIdx.map((i) => (
            <text
              key={i}
              x={centerX(i)}
              y={height - 6}
              // Edge labels hug the plot instead of spilling past it.
              textAnchor={centerX(i) < 32 ? "start" : centerX(i) > plotW - 32 ? "end" : "middle"}
              fontSize="12"
              fill="var(--color-mid-gray)"
              className="font-numeric"
            >
              {shortDay(dates[i])}
            </text>
          ))}
        </svg>
      )}
      {width > 0 && values.every((v) => v === 0) && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-body-sm text-mid-gray" style={{ paddingInlineStart: axisW }}>
          لا توجد بيانات في هذه الفترة
        </p>
      )}
      {hover != null && width > 0 && (
        <div
          className="pointer-events-none absolute top-0 z-10 flex flex-col gap-[2px] whitespace-nowrap rounded-buttons border border-fog bg-pure-white px-10 py-6 shadow-pop"
          style={{
            left: `${tipLeft}%`,
            transform: `translateX(${tipLeft < 15 ? "0%" : tipLeft > 85 ? "-100%" : "-50%"})`,
          }}
        >
          <span className="font-numeric text-body font-bold text-strong">{format(values[hover])}</span>
          <span className="text-caption text-mid-gray">{longDay(dates[hover])}</span>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {byKeys && hover != null ? `${longDay(dates[hover])}: ${format(values[hover])}` : ""}
      </p>
      {/* The wrapper is what hides it: a table ignores a height of one pixel. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <tbody>
            {dates.map((d, i) => (
              <tr key={d}>
                <th scope="row">{longDay(d)}</th>
                <td>{format(values[i] ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Single-value radial gauge (0 to 100). Used for scores. */
export function Gauge({
  value,
  suffix = "%",
  size = 140,
  tone = "brand",
}: {
  value: number;
  suffix?: string;
  size?: number;
  tone?: "brand" | "success" | "danger";
}) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  const len = (pct / 100) * c;
  const stroke = tone === "success" ? "var(--color-success)" : tone === "danger" ? "var(--color-danger)" : "var(--color-aubergine)";
  return (
    <svg viewBox="0 0 140 140" width={size} height={size} style={{ width: size, height: size }} role="img" aria-label={`${value}${suffix}`}>
      <g transform="rotate(-90 70 70)">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--color-fog)" strokeWidth="12" />
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${len} ${c - len}`}
          style={{ transition: "stroke-dasharray 0.8s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </g>
      <text x="70" y="70" textAnchor="middle" dominantBaseline="central" className="font-numeric" fontSize="28" fontWeight="700" fill="var(--color-strong)">
        {value}
        {suffix}
      </text>
    </svg>
  );
}
