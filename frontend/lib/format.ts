/** Left empty, times are written in the zone of the device. */
export type Zone = { timeZone?: string };

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const inRupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export const rupees = (amount: number) => inRupees.format(amount);

const written = (date: Date, zone: Zone, parts: Intl.DateTimeFormatOptions, locale = "en-GB") =>
  new Intl.DateTimeFormat(locale, { ...zone, ...parts }).format(date);

const calendarDay = (date: Date, zone: Zone) =>
  Date.parse(written(date, zone, { year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA")) / DAY;

const timeOf = (date: Date, zone: Zone) => written(date, zone, { hour: "2-digit", minute: "2-digit" });

const SHORT_DATE: Intl.DateTimeFormatOptions[] = [{ weekday: "short" }, { day: "numeric" }, { month: "short" }];
const NEARBY = new Map([
  [-1, "yesterday"],
  [0, "today"],
  [1, "tomorrow"],
]);

/** "tomorrow, 09:40", ready for the middle of a sentence. */
export function moment(iso: string, now: Date, zone: Zone = {}): string {
  const date = new Date(iso);
  const day =
    NEARBY.get(calendarDay(date, zone) - calendarDay(now, zone)) ??
    SHORT_DATE.map((part) => written(date, zone, part)).join(" ");
  return `${day}, ${timeOf(date, zone)}`;
}

/** "09:40" today, "21 Dec, 09:40" on any other day. */
export function clock(iso: string, now: Date, zone: Zone = {}): string {
  const date = new Date(iso);
  const time = timeOf(date, zone);
  if (calendarDay(date, zone) === calendarDay(now, zone)) return time;
  return `${written(date, zone, { day: "numeric", month: "short" })}, ${time}`;
}

export const count = (amount: number, unit: string) => `${amount} ${unit}${amount === 1 ? "" : "s"}`;

function timeLeft(ms: number): string {
  if (ms <= 0) return "time is up";
  if (ms < MINUTE) return "less than a minute left";
  if (ms < HOUR) return `${count(Math.floor(ms / MINUTE), "minute")} left`;
  if (ms < 2 * DAY) return `${count(Math.floor(ms / HOUR), "hour")} left`;
  return `${count(Math.floor(ms / DAY), "day")} left`;
}

/** "Tomorrow, 09:40 (22 hours left)" */
export function deadline(iso: string, now: Date, zone: Zone = {}): string {
  const text = moment(iso, now, zone);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} (${timeLeft(Date.parse(iso) - now.getTime())})`;
}

/** How long to wait, rounded up so that nobody comes back too early. */
export function duration(seconds: number): string {
  if (seconds < 60) return count(seconds, "second");
  if (seconds < 7200) return count(Math.ceil(seconds / 60), "minute");
  return count(Math.ceil(seconds / 3600), "hour");
}

/** "21 Dec 2026" */
export const recordedOn = (iso: string, zone: Zone = {}) =>
  written(new Date(iso), zone, { day: "numeric", month: "short", year: "numeric" });
