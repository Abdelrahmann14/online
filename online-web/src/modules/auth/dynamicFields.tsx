// Teacher-configurable signup inputs: types, one renderer used by BOTH the
// public signup form and the admin live preview, and client validation that
// mirrors SignupFormService on the server.
import { useEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Checkbox, Field, FieldError, FloatField, Select, usePopoverStyle } from "@/components/ui";
import {
  AlignRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Hash,
  ListChecks,
  ListFilter,
  Mail,
  Phone,
  SquareCheck,
  Type,
} from "@/components/icons";

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "phone"
  | "email"
  | "date"
  | "select"
  | "radio"
  | "multiselect"
  | "checkbox";

/** A field as the public form renders it (GET /auth/signup/options). */
export type FormField = {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  placeholder: string | null;
  help_text: string | null;
  options: string[];
  min_value: number | null;
  max_value: number | null;
  required: boolean;
};

export type AnswerValue = string | string[] | boolean;
export type Answers = Record<string, AnswerValue>;

export const FIELD_TYPES: { value: FieldType; label: string; hint: string; icon: typeof Type }[] = [
  { value: "text", label: "نص قصير", hint: "سطر واحد، مثل الاسم أو المدرسة", icon: Type },
  { value: "textarea", label: "نص طويل", hint: "عدة أسطر، مثل ملاحظات أو عنوان", icon: AlignRight },
  { value: "number", label: "رقم", hint: "أرقام فقط، ويمكن تحديد أقل وأكبر قيمة", icon: Hash },
  { value: "phone", label: "رقم موبايل", hint: "11 رقماً يبدأ بـ 01", icon: Phone },
  { value: "email", label: "بريد إلكتروني", hint: "يُتحقق من صيغة البريد", icon: Mail },
  { value: "date", label: "تاريخ", hint: "يختار اليوم والشهر والسنة من قوائم عربية", icon: Calendar },
  { value: "select", label: "قائمة منسدلة", hint: "اختيار واحد من قائمة", icon: ListFilter },
  { value: "radio", label: "اختيار واحد", hint: "أزرار ظاهرة، يختار واحداً", icon: CircleDot },
  { value: "multiselect", label: "اختيار متعدد", hint: "يختار أكثر من إجابة", icon: ListChecks },
  { value: "checkbox", label: "مربع موافقة", hint: "نعم/لا، مثل الموافقة على شرط", icon: SquareCheck },
];

export const CHOICE_TYPES: FieldType[] = ["select", "radio", "multiselect"];
export const BOUNDED_TYPES: FieldType[] = ["text", "textarea", "number"];

export function typeMeta(t: FieldType) {
  return FIELD_TYPES.find((x) => x.value === t) ?? FIELD_TYPES[0];
}

/* ───────────────────────────── validation ───────────────────────────── */

const MOBILE = /^01[0125][0-9]{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Arabic-Indic / Persian digits to ASCII. */
export function asciiDigits(v: string): string {
  return v
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** Phone input: ASCII digits only, +20/0020 folded to 0, max 11. */
export function normalizePhone(v: string): string {
  let out = asciiDigits(v).replace(/[^\d]/g, "");
  if (out.startsWith("0020")) out = "0" + out.slice(4);
  else if (out.startsWith("20") && out.length === 12) out = "0" + out.slice(2);
  return out.slice(0, 11);
}

/** Next phone value from raw typing/paste, or `prev` when it breaks the "01" prefix. */
export function acceptPhone(prev: string, raw: string): string {
  let v = normalizePhone(raw);
  if (/^1[0125]\d{8}$/.test(v)) v = "0" + v; // pasted without the leading 0
  if ((v.length >= 1 && v[0] !== "0") || (v.length >= 2 && v[1] !== "1")) return prev;
  return v;
}

export type DigitMark = "ok" | "bad";

/**
 * A number of fixed length as digit boxes. One real (invisible) input sits on
 * top, so typing, backspace, paste and autofill all behave natively; the boxes
 * only draw its value.
 */
export function DigitBoxes({
  id,
  label,
  length,
  value,
  onChange,
  onBlur,
  error,
  autoComplete = "off",
  type = "tel",
  readOnly = false,
  disabled = false,
  autoFocus = false,
  mark,
}: {
  id: string;
  label: ReactNode;
  length: 6 | 11;
  value: string;
  /** Raw text of the input: the caller keeps what it accepts. */
  onChange: (raw: string) => void;
  onBlur?: () => void;
  error?: string;
  autoComplete?: string;
  type?: "tel" | "text";
  readOnly?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** The whole number was looked up: accepted (green) or not (red). */
  mark?: DigitMark;
}) {
  const invalid = !!error || mark === "bad";
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, length - 1);
  return (
    <div className="flex flex-col gap-6">
      <FloatField label={label} htmlFor={id} filled invalid={invalid}>
        <div
          dir="ltr"
          className={`relative grid gap-4 transition-opacity sm:gap-6 ${length === 11 ? "grid-cols-11" : "grid-cols-6"} ${disabled ? "opacity-50" : ""}`}
        >
          {Array.from({ length }, (_, i) => (
            <span
              key={i}
              aria-hidden
              data-open={focused && i === active ? "true" : undefined}
              data-invalid={error ? "true" : undefined}
              data-mark={error ? undefined : mark}
              style={{ "--i": i } as CSSProperties}
              className={`field-box flex items-center justify-center !px-0 !py-0 font-numeric font-bold ${
                length === 11 ? "h-[46px] text-body" : "h-[56px] text-subheading"
              }`}
            >
              {value[i] ?? ""}
            </span>
          ))}
          <input
            id={id}
            name={id}
            type={type}
            inputMode="numeric"
            autoComplete={autoComplete}
            autoFocus={autoFocus}
            // Room for a number pasted with its country code and spaces, or a whole message.
            maxLength={200}
            value={value}
            readOnly={readOnly}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              onBlur?.();
            }}
            aria-invalid={invalid ? true : undefined}
            className="absolute inset-0 size-full cursor-text text-body opacity-0 disabled:cursor-not-allowed"
          />
        </div>
      </FloatField>
      {error && <FieldError message={error} />}
    </div>
  );
}

/** Egyptian mobile. Arabic digits become Latin; the "01" start is enforced. */
export function PhoneBoxes({
  onChange,
  ...rest
}: {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: string;
  autoComplete?: string;
  autoFocus?: boolean;
  mark?: DigitMark;
}) {
  return <DigitBoxes {...rest} length={11} onChange={(raw) => onChange(acceptPhone(rest.value, raw))} />;
}

function isEmpty(v: AnswerValue | undefined): boolean {
  if (v === undefined || v === false) return true;
  if (Array.isArray(v)) return v.length === 0;
  return String(v).trim() === "";
}

/** An answer without the picks staff have since taken off the list: nobody could
 *  see them to unpick them, and the server refuses them. */
export function livePicks(f: FormField, v: AnswerValue | undefined): AnswerValue | undefined {
  return f.type === "multiselect" && Array.isArray(v) ? v.filter((o) => f.options.includes(o)) : v;
}

/** Same rules and wording as the server. */
export function validateField(f: FormField, answer: AnswerValue | undefined): string | undefined {
  const v = livePicks(f, answer);
  if (isEmpty(v)) {
    if (!f.required) return undefined;
    return f.type === "checkbox" ? `يجب الموافقة على «${f.label}»` : `${f.label} مطلوب`;
  }
  if (f.type === "checkbox" || f.type === "multiselect") return undefined;
  const s = String(v).trim();
  switch (f.type) {
    case "phone":
      return MOBILE.test(s) ? undefined : `${f.label}: رقم غير صحيح (11 رقماً يبدأ بـ 01)`;
    case "email":
      return EMAIL.test(s) && s.length <= 190 ? undefined : `${f.label}: بريد إلكتروني غير صالح`;
    case "number": {
      const n = Number(asciiDigits(s).replace("٫", "."));
      if (!Number.isFinite(n)) return `${f.label}: اكتب رقماً صحيحاً`;
      if (f.min_value != null && n < f.min_value) return `${f.label}: أقل قيمة ${f.min_value}`;
      if (f.max_value != null && n > f.max_value) return `${f.label}: أكبر قيمة ${f.max_value}`;
      return undefined;
    }
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? undefined : `${f.label}: تاريخ غير صالح`;
    case "select":
    case "radio":
      return f.options.includes(s) ? undefined : `اختيار غير موجود في «${f.label}»`;
    default: {
      const max = f.max_value ?? (f.type === "textarea" ? 1000 : 190);
      if (f.min_value != null && s.length < f.min_value) return `${f.label}: ${f.min_value} حروف على الأقل`;
      if (s.length > max) return `${f.label}: ${max} حرفاً كحد أقصى`;
      return undefined;
    }
  }
}

/* ────────────────────────────── renderer ────────────────────────────── */

export function fieldDomId(key: string) {
  return `su-${key}`;
}

export function DynamicField({
  field: f,
  value,
  onChange,
  onBlur,
  error,
  mark,
}: {
  field: FormField;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue) => void;
  onBlur?: () => void;
  error?: string;
  /** A phone field whose number was looked up. */
  mark?: DigitMark;
}) {
  const id = fieldDomId(f.key);
  const label = f.required ? f.label : `${f.label} (اختياري)`;
  const str = typeof value === "string" ? value : "";
  const help = f.help_text && !error ? <p className="text-caption text-mid-gray">{f.help_text}</p> : null;

  if (f.type === "checkbox") {
    return (
      <div id={id} tabIndex={-1} className="flex flex-col gap-4 outline-none">
        <Checkbox
          checked={value === true}
          onChange={(c) => {
            onChange(c);
            onBlur?.();
          }}
          className={`-mx-8 ${error ? "text-danger-fg" : ""}`}
        >
          <span>
            {f.label}
            {!f.required && <span className="text-mid-gray"> (اختياري)</span>}
          </span>
        </Checkbox>
        {help}
        {error && <FieldError message={error} />}
      </div>
    );
  }

  if (f.type === "radio" || f.type === "multiselect") {
    const multi = f.type === "multiselect";
    const live = livePicks(f, value);
    const picked = multi ? (Array.isArray(live) ? live : []) : [str];
    return (
      <fieldset className="flex flex-col gap-6">
        <legend className="mb-6 text-caption font-semibold text-charcoal">
          {label}
          {multi && <span className="font-normal text-mid-gray"> · يمكنك اختيار أكثر من إجابة</span>}
        </legend>
        <div
          id={id}
          tabIndex={-1}
          role={multi ? "group" : "radiogroup"}
          className="grid grid-cols-1 gap-8 outline-none min-[420px]:grid-cols-2"
        >
          {f.options.map((o) => {
            const on = picked.includes(o);
            return (
              <ChoiceButton
                key={o}
                multi={multi}
                checked={on}
                invalid={!!error}
                onClick={() => {
                  if (multi) onChange(on ? picked.filter((p) => p !== o) : [...picked, o]);
                  else onChange(o);
                  onBlur?.();
                }}
              >
                {o}
              </ChoiceButton>
            );
          })}
        </div>
        {help}
        {error && <FieldError message={error} />}
      </fieldset>
    );
  }

  if (f.type === "select") {
    return (
      <div id={id} tabIndex={-1} className="flex flex-col gap-6 outline-none">
        <Select
          label={label}
          value={str || null}
          onChange={(v) => {
            onChange(v ?? "");
            onBlur?.();
          }}
          options={f.options.map((o) => ({ value: o, label: o }))}
          placeholder={f.placeholder || "اختر..."}
          error={error}
        />
        {help}
      </div>
    );
  }

  if (f.type === "date") {
    return (
      <div className="flex flex-col gap-6">
        <DatePicker id={id} label={f.label} floatLabel={label} value={str} onChange={onChange} onBlur={onBlur} invalid={!!error} />
        {help}
        {error && <FieldError message={error} />}
      </div>
    );
  }

  if (f.type === "textarea") {
    return (
      <div className="flex flex-col gap-6">
        <FloatField label={label} htmlFor={id} invalid={!!error}>
          <textarea
            id={id}
            rows={3}
            value={str}
            placeholder={f.placeholder || " "}
            maxLength={f.max_value ?? 1000}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onBlur}
            aria-invalid={error ? true : undefined}
            className="field-box block"
          />
        </FloatField>
        {help}
        {error && <FieldError message={error} />}
      </div>
    );
  }

  if (f.type === "phone") {
    return (
      <div className="flex flex-col gap-6">
        <PhoneBoxes id={id} label={label} value={str} onChange={onChange} onBlur={onBlur} error={error} mark={mark} />
        {help}
      </div>
    );
  }

  const byType: Record<string, Partial<InputHTMLAttributes<HTMLInputElement>>> = {
    text: { type: "text" },
    number: { type: "text", inputMode: "decimal", dir: "ltr", className: "font-numeric" },
    email: { type: "email", inputMode: "email", dir: "ltr", autoComplete: "off" },
  };
  return (
    <div className="flex flex-col gap-6">
      <Field
        id={id}
        label={label}
        value={str}
        placeholder={f.placeholder ?? undefined}
        maxLength={f.type === "text" ? (f.max_value ?? 190) : undefined}
        onChange={(e) => {
          const raw = e.target.value;
          onChange(f.type === "number" ? asciiDigits(raw).replace(/[^\d.\-٫]/g, "") : raw);
        }}
        onBlur={onBlur}
        error={error}
        {...byType[f.type]}
      />
      {help}
    </div>
  );
}

export function ChoiceButton({
  checked,
  onClick,
  invalid,
  multi = false,
  children,
}: {
  checked: boolean;
  onClick: () => void;
  invalid: boolean;
  multi?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={checked}
      onClick={onClick}
      className={`flex min-h-[44px] items-center justify-between gap-6 rounded-buttons border px-12 py-8 text-start text-body-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/60 ${
        checked
          ? "border-aubergine bg-purple-haze text-brand"
          : `${invalid ? "border-danger/60" : "border-field-line"} bg-pure-white text-charcoal hover:border-aubergine/50 hover:bg-purple-haze`
      }`}
    >
      {children}
      <span
        aria-hidden
        className={`flex size-[18px] shrink-0 items-center justify-center border transition ${multi ? "rounded-tags" : "rounded-pills"} ${
          checked ? "border-aubergine bg-aubergine text-white" : "border-steel"
        }`}
      >
        {checked && <Check className="size-[12px]" />}
      </span>
    </button>
  );
}

/* ────────────────────────── edit existing answers ────────────────────────── */

const WIDE = new Set<FieldType>(["textarea", "radio", "multiselect", "checkbox"]);

/** Starting answers from a profile's `extra_fields` (null → undefined). */
export function answersFrom(list: { field: FormField; value: AnswerValue | null }[]): Answers {
  const out: Answers = {};
  for (const x of list) if (x.value != null) out[x.field.key] = x.value;
  return out;
}

/** A profile's fields for editing: a choice picked before staff took it off the
 *  list stays on this member's list, so saving does not lose it. */
export function fieldsFrom(list: { field: FormField; value: AnswerValue | null }[]): FormField[] {
  return list.map(({ field, value }) => {
    if (value == null || !CHOICE_TYPES.includes(field.type)) return field;
    const old = (Array.isArray(value) ? value : [String(value)]).filter((o) => !field.options.includes(o));
    return old.length ? { ...field, options: [...field.options, ...old] } : field;
  });
}

/** Every listed field with its current value, for a save that may clear answers. */
export function answersPayload(fields: FormField[], answers: Answers): Answers {
  const out: Answers = {};
  for (const f of fields) {
    const v = answers[f.key];
    out[f.key] = v ?? (f.type === "multiselect" ? [] : f.type === "checkbox" ? false : "");
  }
  return out;
}

/** The teacher's fields as an editable two-column grid (admin member modal, student profile). */
export function AnswersGrid({
  fields,
  answers,
  onChange,
  errors = {},
}: {
  fields: FormField[];
  answers: Answers;
  onChange: (key: string, value: AnswerValue) => void;
  errors?: Record<string, string | undefined>;
}) {
  if (fields.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
      {fields.map((f) => (
        <div key={f.key} className={WIDE.has(f.type) ? "sm:col-span-2" : ""}>
          <DynamicField field={f} value={answers[f.key]} onChange={(v) => onChange(f.key, v)} error={errors[f.key]} />
        </div>
      ))}
    </div>
  );
}

/* ───────────────────────────── date picker ───────────────────────────── */

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
// Week starts Saturday (Egypt). Single letters keep seven columns readable on phones.
const WEEKDAYS = [
  { short: "س", long: "السبت" },
  { short: "ح", long: "الأحد" },
  { short: "ن", long: "الاثنين" },
  { short: "ث", long: "الثلاثاء" },
  { short: "ر", long: "الأربعاء" },
  { short: "خ", long: "الخميس" },
  { short: "ج", long: "الجمعة" },
];
const MIN_YEAR = 1900;
const YEARS_PER_PAGE = 12;

type Ymd = { y: number; m: number; d: number };
type View = "years" | "months" | "days";

function parseYmd(v: string): Ymd | null {
  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return p ? { y: +p[1], m: +p[2], d: +p[3] } : null;
}
const pad = (n: number) => String(n).padStart(2, "0");
const toIso = ({ y, m, d }: Ymd) => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();

/**
 * Arabic popover date picker: year grid → month grid → day calendar.
 * Replaces three native selects whose year list was a 100-row scroll.
 * Birth-date fields (label mentions ميلاد) open on a student-age decade and
 * refuse future dates. Emits "YYYY-MM-DD" or "".
 */
export function DatePicker({
  id,
  label,
  floatLabel,
  value,
  onChange,
  onBlur,
  invalid,
}: {
  id: string;
  label: string;
  /** Floating label text (with the "(اختياري)" suffix when optional). */
  floatLabel?: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  invalid: boolean;
}) {
  const now = new Date();
  const today: Ymd = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  const birth = /ميلاد|birth/i.test(label);
  const maxYear = birth ? today.y : today.y + 10;
  const anchor = birth ? today.y - 15 : today.y;
  const selected = parseYmd(value);

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("years");
  const [cursor, setCursor] = useState({ y: anchor, m: 1 });
  const [pageStart, setPageStart] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const pageFor = (y: number) => Math.max(MIN_YEAR, Math.min(y - 7, maxYear - YEARS_PER_PAGE + 1));
  const afterToday = (d: Ymd) => birth && toIso(d) > toIso(today);

  function openPicker() {
    const base = selected ?? { y: anchor, m: 1, d: 1 };
    setCursor({ y: base.y, m: base.m });
    setPageStart(pageFor(base.y));
    setView(selected ? "days" : "years");
    setOpen(true);
  }
  function close(refocus: boolean) {
    setOpen(false);
    onBlur?.();
    if (refocus) triggerRef.current?.focus();
  }
  function pick(d: number) {
    onChange(toIso({ ...cursor, d }));
    close(true);
  }

  // Fixed-position panel under the trigger, flipped above it near the bottom
  // of the screen, kept on screen while the page or a modal body scrolls.
  const panelStyle = usePopoverStyle(open, triggerRef, panelRef, 300, "right");
  const placed = panelStyle.visibility !== "hidden";

  // Outside click closes; focus moves into the panel so keyboard users land on it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !panelRef.current?.contains(t)) close(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open || !placed) return;
    const el = panelRef.current?.querySelector<HTMLElement>("[data-current]") ?? panelRef.current?.querySelector<HTMLElement>("[data-cell]:not(:disabled)");
    el?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view, placed]);

  const shown = selected ? `${selected.d} ${MONTHS[selected.m - 1]} ${selected.y}` : null;

  // Header: title + previous / next (RTL: previous sits on the right).
  let title: ReactNode;
  let prev: (() => void) | null = null;
  let next: (() => void) | null = null;
  if (view === "years") {
    const end = Math.min(pageStart + YEARS_PER_PAGE - 1, maxYear);
    title = (
      <span dir="ltr" className="font-numeric">
        {`${pageStart} – ${end}`}
      </span>
    );
    if (pageStart > MIN_YEAR) prev = () => setPageStart((s) => Math.max(MIN_YEAR, s - YEARS_PER_PAGE));
    if (end < maxYear) next = () => setPageStart((s) => s + YEARS_PER_PAGE);
  } else if (view === "months") {
    title = (
      <HeaderLink onClick={() => { setPageStart(pageFor(cursor.y)); setView("years"); }}>
        <span className="font-numeric">{cursor.y}</span>
      </HeaderLink>
    );
    if (cursor.y > MIN_YEAR) prev = () => setCursor((c) => ({ ...c, y: c.y - 1 }));
    if (cursor.y < maxYear) next = () => setCursor((c) => ({ ...c, y: c.y + 1 }));
  } else {
    title = (
      <span className="flex items-center gap-4">
        <HeaderLink onClick={() => setView("months")}>{MONTHS[cursor.m - 1]}</HeaderLink>
        <HeaderLink onClick={() => { setPageStart(pageFor(cursor.y)); setView("years"); }}>
          <span className="font-numeric">{cursor.y}</span>
        </HeaderLink>
      </span>
    );
    const canPrev = cursor.y > MIN_YEAR || cursor.m > 1;
    const canNext = cursor.y < maxYear || cursor.m < 12;
    if (canPrev) prev = () => setCursor((c) => (c.m === 1 ? { y: c.y - 1, m: 12 } : { ...c, m: c.m - 1 }));
    if (canNext && !afterToday({ ...(cursor.m === 12 ? { y: cursor.y + 1, m: 1 } : { y: cursor.y, m: cursor.m + 1 }), d: 1 }))
      next = () => setCursor((c) => (c.m === 12 ? { y: c.y + 1, m: 1 } : { ...c, m: c.m + 1 }));
  }

  const cell = (active: boolean, extra = "") =>
    `flex items-center justify-center rounded-buttons text-body-sm font-semibold transition outline-none focus-visible:ring-2 focus-visible:ring-info/60 disabled:cursor-not-allowed disabled:text-fog ${
      active ? "bg-aubergine text-white" : "text-charcoal hover:bg-purple-haze hover:text-brand"
    } ${extra}`;

  let body: ReactNode;
  if (view === "years") {
    const years = Array.from({ length: YEARS_PER_PAGE }, (_, i) => pageStart + i);
    body = (
      <div className="grid grid-cols-4 gap-6">
        {years.map((y) => {
          const cur = selected ? selected.y === y : y === anchor;
          return (
            <button
              key={y}
              type="button"
              data-cell
              data-current={cur || undefined}
              disabled={y > maxYear}
              onClick={() => { setCursor((c) => ({ ...c, y })); setView("months"); }}
              className={cell(selected?.y === y, `h-[44px] font-numeric ${!selected && y === anchor ? "ring-1 ring-accent-line" : ""}`)}
            >
              {y}
            </button>
          );
        })}
      </div>
    );
  } else if (view === "months") {
    body = (
      <div className="grid grid-cols-3 gap-6">
        {MONTHS.map((name, i) => {
          const m = i + 1;
          const on = selected?.y === cursor.y && selected.m === m;
          return (
            <button
              key={name}
              type="button"
              data-cell
              data-current={on || (!selected && m === 1) || undefined}
              disabled={afterToday({ y: cursor.y, m, d: 1 })}
              onClick={() => { setCursor((c) => ({ ...c, m })); setView("days"); }}
              className={cell(on, "h-[44px]")}
            >
              {name}
            </button>
          );
        })}
      </div>
    );
  } else {
    const count = daysIn(cursor.y, cursor.m);
    const lead = (new Date(cursor.y, cursor.m - 1, 1).getDay() + 1) % 7; // Sat = 0
    body = (
      <div className="grid grid-cols-7 gap-[2px]">
        {WEEKDAYS.map((w) => (
          <abbr key={w.long} title={w.long} className="pb-4 text-center text-caption font-semibold text-mid-gray no-underline">
            {w.short}
          </abbr>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const d = i + 1;
          const on = selected?.y === cursor.y && selected.m === cursor.m && selected.d === d;
          const isToday = today.y === cursor.y && today.m === cursor.m && today.d === d;
          return (
            <button
              key={d}
              type="button"
              data-cell
              data-current={on || undefined}
              disabled={afterToday({ y: cursor.y, m: cursor.m, d })}
              aria-label={`${d} ${MONTHS[cursor.m - 1]} ${cursor.y}`}
              aria-pressed={on}
              onClick={() => pick(d)}
              className={cell(on, `h-[38px] font-numeric ${isToday && !on ? "ring-1 ring-aubergine/40" : ""}`)}
            >
              {d}
            </button>
          );
        })}
      </div>
    );
  }

  const hint = view === "years" ? "اختر السنة" : view === "months" ? "اختر الشهر" : "اختر اليوم";

  return (
    <>
      <FloatField label={floatLabel ?? label} htmlFor={id} filled={!!shown || open} invalid={invalid}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close(false) : openPicker())}
        onBlur={() => {
          if (!open) onBlur?.();
        }}
        data-open={open ? "true" : undefined}
        data-invalid={invalid ? "true" : undefined}
        className="field-box flex items-center gap-8 pe-12 text-start"
      >
        <span className={`flex-1 truncate ${shown ? "text-strong" : "text-steel"}`}>{shown ?? (open ? "اختر التاريخ" : "\u00a0")}</span>
        <Calendar aria-hidden className={`size-[18px] shrink-0 transition ${open ? "text-field-focus" : "text-steel"}`} />
      </button>
      </FloatField>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={label}
            dir="rtl"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                close(true);
              }
            }}
            style={panelStyle}
            className="no-scrollbar z-[70] overflow-y-auto rounded-cards border border-fog bg-pure-white p-12 shadow-pop animate-scale-in"
          >
            <div className="mb-10 flex items-center justify-between gap-8">
              <NavArrow label="السابق" onClick={prev}>
                <ChevronRight className="size-[18px]" />
              </NavArrow>
              <div className="flex flex-col items-center">
                <span className="text-body-sm font-semibold text-strong">{title}</span>
                <span className="text-caption text-mid-gray">{hint}</span>
              </div>
              <NavArrow label="التالي" onClick={next}>
                <ChevronLeft className="size-[18px]" />
              </NavArrow>
            </div>
            {body}
            {(selected || view !== "years") && (
              <div className="mt-10 flex items-center justify-between border-t border-fog pt-10">
                {view !== "years" ? (
                  <button
                    type="button"
                    onClick={() => setView(view === "days" ? "months" : "years")}
                    className="rounded-buttons px-8 py-4 text-caption font-semibold text-charcoal hover:bg-purple-haze"
                  >
                    رجوع
                  </button>
                ) : (
                  <span />
                )}
                {selected && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange("");
                      close(true);
                    }}
                    className="rounded-buttons px-8 py-4 text-caption font-semibold text-danger-fg hover:bg-danger-soft"
                  >
                    مسح التاريخ
                  </button>
                )}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function HeaderLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-buttons px-6 py-[2px] text-body-sm font-semibold text-strong transition hover:bg-purple-haze hover:text-brand"
    >
      {children}
    </button>
  );
}

function NavArrow({ label, onClick, children }: { label: string; onClick: (() => void) | null; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={!onClick}
      onClick={onClick ?? undefined}
      className="flex size-[36px] items-center justify-center rounded-buttons text-charcoal transition hover:bg-purple-haze disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}
