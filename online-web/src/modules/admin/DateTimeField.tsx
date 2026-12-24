import { useEffect, useState } from "react";
import { FieldError, Select } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

const pad = (n: number) => String(n).padStart(2, "0");
/** How many days ahead (today included) the day picker offers. */
const DAYS_AHEAD = 30;

/** `day` is a local calendar day key "YYYY-MM-DD". */
type Parts = { day: string | null; hour: number; minute: number; pm: boolean };

const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function dateOfKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function parse(value: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function partsOf(d: Date | null): Parts {
  if (!d) return { day: null, hour: 8, minute: 0, pm: true };
  const h = d.getHours();
  return { day: dayKey(d), hour: h % 12 === 0 ? 12 : h % 12, minute: d.getMinutes(), pm: h >= 12 };
}

function isoOf(p: Parts): string {
  if (p.day == null) return "";
  const base = dateOfKey(p.day);
  const h24 = (p.hour % 12) + (p.pm ? 12 : 0);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h24, p.minute).toISOString();
}

const HOURS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

function dayLabel(d: Date, today: boolean): string {
  const date = d.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long" });
  if (today) return `اليوم ${date}`;
  return `${d.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long" })} ${date}`;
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

  const now = new Date();
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    return { value: dayKey(d), label: dayLabel(d, i === 0) };
  });
  // A saved day outside the window (already passed, or far ahead) still shows as picked.
  if (p.day != null && !days.some((d) => d.value === p.day)) {
    const saved = { value: p.day, label: dayLabel(dateOfKey(p.day), false) };
    if (dateOfKey(p.day).getTime() < now.getTime()) days.unshift(saved);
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
      <p className="text-body-sm font-bold text-strong">{label}</p>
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
