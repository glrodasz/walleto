import { isoDay } from "../../export/helpers/range";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: string): boolean {
  return MONTH.test(value);
}

/** "2026-09": the calendar month `date` falls in for someone in `timeZone` (UTC when unset). */
export function monthOf(date: Date, timeZone?: string): string {
  return isoDay(date, timeZone).slice(0, 7);
}

/** The month before `month`, as a key. */
export function previousMonth(month: string): string {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 2, 1)).toISOString().slice(0, 7);
}
