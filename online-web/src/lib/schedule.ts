// The weekly schedule: days count from Saturday (0) to Friday (6), times are
// minutes after midnight on Cairo's clock.

import { TIME_ZONE } from "./format";

export const DAYS = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];
export const DAY_MINUTES = 24 * 60;

/** 960 → "4:00 م"; the end of the day (1440) is "12:00 ص". */
export function formatMinute(minute: number): string {
  const h = Math.floor(minute / 60) % 24;
  return `${h % 12 || 12}:${String(minute % 60).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`;
}

/** 16 → "4 م". */
export const formatHour = (hour: number) => formatMinute(hour * 60).replace(":00", "");

export const formatDays = (days: number[]) => days.map((d) => DAYS[d]).join("، ");

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const WEEK = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];

/** What Cairo's calendar and clock show now, wherever this device is. */
export function cairoNow(at = new Date()): { day: number; minute: number } {
  const p = Object.fromEntries(clock.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: WEEK.indexOf(p.weekday), minute: Number(p.hour) * 60 + Number(p.minute) };
}
