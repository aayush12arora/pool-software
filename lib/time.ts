import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { addDays } from "date-fns";

export const DEFAULT_TZ = "Asia/Kolkata";

/** Local calendar date (yyyy-MM-dd) of an instant in the club's timezone. */
export function localDate(instant: Date | string, tz = DEFAULT_TZ): string {
  return formatInTimeZone(new Date(instant), tz, "yyyy-MM-dd");
}

/** UTC instants bounding a local-date range [from 00:00, to+1 00:00). */
export function localRangeToUtc(fromDate: string, toDate: string, tz = DEFAULT_TZ): { start: Date; end: Date } {
  const start = fromZonedTime(`${fromDate}T00:00:00`, tz);
  const endDay = addDays(new Date(`${toDate}T00:00:00Z`), 1).toISOString().slice(0, 10);
  const end = fromZonedTime(`${endDay}T00:00:00`, tz);
  return { start, end };
}

export function todayLocal(tz = DEFAULT_TZ): string {
  return localDate(new Date(), tz);
}

export function formatLocal(instant: Date | string | null | undefined, tz = DEFAULT_TZ, pattern = "dd MMM yyyy, hh:mm a"): string {
  if (!instant) return "—";
  return formatInTimeZone(new Date(instant), tz, pattern);
}

/** ISO week start (Monday) for a yyyy-MM-dd local date. */
export function weekKey(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  return addDays(d, -day).toISOString().slice(0, 10);
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}
