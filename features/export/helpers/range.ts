export const EXPORT_MONTHS = [3, 6, 12] as const;
export type ExportMonths = (typeof EXPORT_MONTHS)[number];

export const EXPORT_FORMATS = ["csv", "xlsx"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportRange {
  /** YYYY-MM-DD, both ends included. */
  from: string;
  to: string;
}

export const isExportMonths = (value: number): value is ExportMonths =>
  (EXPORT_MONTHS as readonly number[]).includes(value);

export const isExportFormat = (value: string): value is ExportFormat =>
  (EXPORT_FORMATS as readonly string[]).includes(value);

/**
 * The calendar day `date` falls on in `timeZone`, as YYYY-MM-DD. Rows are
 * stored at the owner's local midnight, so reading them in the server's UTC
 * would move many of them to the day before. An unknown zone reads UTC.
 */
export function isoDay(date: Date, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * "The last N months": the N whole months before this one, plus this month
 * up to today. On 2 Dec, 3 months is 1 Sep – 2 Dec: whole months compare
 * cleanly, and nothing logged this month is left out.
 */
export function exportRange(today: string, months: ExportMonths): ExportRange {
  const [y, m] = today.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1 - months, 1));
  return { from: start.toISOString().slice(0, 10), to: today };
}

export function exportFileName(range: ExportRange, format: ExportFormat): string {
  return `walleto-${range.from}-${range.to}.${format}`;
}
