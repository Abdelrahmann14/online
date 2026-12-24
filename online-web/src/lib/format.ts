// Text rules (from Center TEXT_RULES.md): Arabic UI, but LATIN digits
// everywhere; Arabic month names with Latin numerals; money as EGP.
// No em/en dashes anywhere in UI copy.

/** Latin-digit thousands grouping, e.g. 12345 -> "12,345". */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** Money in EGP, Latin digits: 50 -> "50.00 ج.م." */
/** Total study time for cards: 5400 → "1.5 ساعة", 1500 → "25 دقيقة". */
export function formatHours(seconds: number): string {
  if (seconds <= 0) return "لا يوجد";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} دقيقة`;
  const h = Math.round((seconds / 3600) * 10) / 10;
  return `${h.toLocaleString("en-US")} ساعة`;
}

export function formatMoney(amount: number): string {
  return `${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ج.م.`;
}

/** Arabic labels for the seeded system roles; custom roles pass through as-is. */
const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "مدير عام",
  ADMIN: "مدير",
  ASSISTANT: "مساعد",
  STUDENT: "طالب",
};

export function roleLabel(name: string): string {
  return ROLE_LABELS[name] ?? name;
}

/** Date with Arabic month names but Latin numerals, e.g. "3 مايو 2010". */
export function formatDate(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleDateString("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatDateTime(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleString("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Row timestamp, short and exact (as in Center): "24/9/2026، 9:25 م". */
export function formatStamp(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" });
}
