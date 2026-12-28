// Text rules (from Center TEXT_RULES.md): Arabic UI, but LATIN digits
// everywhere; Arabic month names with Latin numerals; money as EGP.
// No em/en dashes anywhere in UI copy.

/** Latin-digit thousands grouping, e.g. 12345 -> "12,345". */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** Total study time for cards: 1500 → "25 دقيقة", 5400 → "1.5 ساعة", 10800 → "3 ساعات". */
export function formatHours(seconds: number): string {
  if (!(seconds > 0)) return "لا يوجد";
  const min = Math.max(1, Math.round(seconds / 60));
  if (min === 1) return "دقيقة واحدة";
  if (min === 2) return "دقيقتان";
  if (min < 60) return `${min} ${min <= 10 ? "دقائق" : "دقيقة"}`;
  const h = Math.round((seconds / 3600) * 10) / 10;
  if (h === 1) return "ساعة واحدة";
  if (h === 2) return "ساعتان";
  const tail = h % 100;
  return `${h.toLocaleString("en-US")} ${Number.isInteger(h) && tail >= 3 && tail <= 10 ? "ساعات" : "ساعة"}`;
}

/** "محاضرة واحدة", "محاضرتان", "5 محاضرات", "12 محاضرة": the counted noun
 *  follows the number in Arabic. */
export function formatLectures(n: number): string {
  if (n === 1) return "محاضرة واحدة";
  if (n === 2) return "محاضرتان";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "محاضرات" : "محاضرة"}`;
}

/** "كورس واحد", "كورسان", "5 كورسات", "20 كورس" (no tanween: owner's pick). */
export function formatCourses(n: number): string {
  if (n === 1) return "كورس واحد";
  if (n === 2) return "كورسان";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "كورسات" : "كورس"}`;
}

/** "فيديو واحد", "فيديوهان", "3 فيديوهات", "12 فيديو". */
export function formatVideos(n: number): string {
  if (n === 1) return "فيديو واحد";
  if (n === 2) return "فيديوهان";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "فيديوهات" : "فيديو"}`;
}

/** "امتحان واحد", "امتحانان", "3 امتحانات", "12 امتحانًا". */
export function formatExams(n: number): string {
  if (n === 1) return "امتحان واحد";
  if (n === 2) return "امتحانان";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "امتحانات" : tail >= 11 ? "امتحانًا" : "امتحان"}`;
}

/** Money in EGP, Latin digits: 50 -> "50.00 ج.م." */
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

/** Every day and hour on the platform is Cairo's, wherever the device is and
 *  whatever its clock is set to: the exams, codes and gifts go by it. */
export const TIME_ZONE = "Africa/Cairo";

const cairo = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { ...options, timeZone: TIME_ZONE });
  return (value: string | Date) => {
    const d = typeof value === "string" ? new Date(value) : value;
    return Number.isNaN(d.getTime()) ? "غير معروف" : format.format(d);
  };
};

/** Date with Arabic month names but Latin numerals, e.g. "3 مايو 2010". */
export const formatDate = cairo({ day: "numeric", month: "long", year: "numeric" });

export const formatDateTime = cairo({ day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Row timestamp, short and exact (as in Center): "24/9/2026، 9:25 م". */
export const formatStamp = cairo({ dateStyle: "short", timeStyle: "short" });
