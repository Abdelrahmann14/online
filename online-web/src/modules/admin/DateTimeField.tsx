import { useEffect, useState } from "react";
import { FieldError, Select } from "@/components/ui";
import { TIME_ZONE, formatDateTime } from "@/lib/format";

const pad = (n: number) => String(n).padStart(2, "0");
/** How many days ahead (today included) the day picker offers. */
const DAYS_AHEAD = 30;

/** `day` is a calendar day in Cairo, "YYYY-MM-DD"; the hour is Cairo's too, wherever this device is. */
type Parts = { day: string | null; hour: number; minute: number; pm: boolean };

const cairoClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** What Cairo's clock and calendar show at this moment. */
function cairoAt(d: Date): { day: string; hour: number; minute: number } {
  const p = Object.fromEntries(cairoClock.formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
}

/** The same reading taken as UTC, in ms: only for comparing one reading with another. */
function reading(day: string, hour = 0, minute = 0): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d, hour, minute);
}

function parse(value: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function partsOf(d: Date | null): Parts {
  if (!d) return { day: null, hour: 8, minute: 0, pm: true };
  const { day, hour, minute } = cairoAt(d);
  return { day, hour: hour % 12 === 0 ? 12 : hour % 12, minute, pm: hour >= 12 };
}

/** The moment Cairo's clock shows these parts. */
function isoOf(p: Parts): string {
  if (p.day == null) return "";
  const wanted = reading(p.day, (p.hour % 12) + (p.pm ? 12 : 0), p.minute);
  let t = wanted;
  // Twice: the first step may land on the other side of a summer-time change.
  for (let i = 0; i < 2; i++) {
    const shown = cairoAt(new Date(t));
    t += wanted - reading(shown.day, shown.hour, shown.minute);
  }
  return new Date(t).toISOString();
}

const HOURS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

const dateLabel = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", day: "numeric", month: "long" });
const weekday = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", weekday: "long" });

function dayLabel(day: string, today: boolean): string {
  const at = reading(day);
  return `${today ? "اليوم" : weekday.format(at)} ${dateLabel.format(at)}`;
}

/**
 * Day + time picker for a moment in the next 30 days (crossing month ends).
 * Days already gone are not offered; a saved value outside that window still
 * shows as picked. Emits an ISO instant ("" until a day is picked) and follows
 * the `value` prop when it changes from outside (another item opened).
 */
export function DateTimeField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  error?: string;
}) {
  const [p, setP] = useState<Parts>(() => partsOf(parse(value)));
  // Re-sync when the parent hands a value this field did not emit.
  useEffect(() => {
    setP((cur) => (isoOf(cur) === value ? cur : partsOf(parse(value))));
  }, [value]);

  function update(patch: Partial<Parts>) {
    const next = { ...p, ...patch };
    setP(next);
    onChange(isoOf(next));
  }

  const today = cairoAt(new Date()).day;
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => {
    const day = new Date(reading(today) + i * 86_400_000).toISOString().slice(0, 10);
    return { value: day, label: dayLabel(day, i === 0) };
  });
  // A saved day outside the window (already passed, or far ahead) still shows as picked.
  if (p.day != null && !days.some((d) => d.value === p.day)) {
    const saved = { value: p.day, label: dayLabel(p.day, false) };
    if (p.day < today) days.unshift(saved);
    else days.push(saved);
  }

  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!minutes.includes(p.minute)) {
    minutes.push(p.minute);
    minutes.sort((a, b) => a - b);
  }
  const past = value && new Date(value).getTime() <= Date.now();

  return (
    <div className="flex flex-col gap-8">
      <p className="text-body-sm font-semibold text-strong">{label}</p>
      <div className="grid grid-cols-2 gap-8 sm:grid-cols-[1.8fr_1fr_1fr_1fr]">
        <Select label="اليوم" value={p.day} onChange={(v) => update({ day: v || null })} options={days} />
        <Select label="الساعة" value={String(p.hour)} onChange={(v) => update({ hour: Number(v) || 12 })} options={HOURS} />
        <Select
          label="الدقيقة"
          value={String(p.minute)}
          onChange={(v) => update({ minute: Number(v) || 0 })}
          options={minutes.map((m) => ({ value: String(m), label: pad(m) }))}
        />
        <Select
          label="ص / م"
          value={p.pm ? "pm" : "am"}
          onChange={(v) => update({ pm: v === "pm" })}
          options={[
            { value: "am", label: "صباحًا" },
            { value: "pm", label: "مساءً" },
          ]}
        />
      </div>
      {error ? (
        <FieldError message={error} />
      ) : value ? (
        <p className="text-caption text-mid-gray">
          {past ? "انتهى هذا الموعد، والنتيجة ظاهرة للطلاب بالفعل." : `ستظهر النتيجة للطلاب في ${formatDateTime(value)}`}
        </p>
      ) : null}
    </div>
  );
}
