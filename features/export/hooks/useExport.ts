import { useState } from "react";
import { exportRange, isoDay, type ExportFormat, type ExportMonths } from "../helpers/range";

/** The name the server gave the file, or a fallback when the header is missing. */
export function fileNameFrom(disposition: string | null, fallback: string): string {
  return disposition?.match(/filename="([^"]+)"/)?.[1] ?? fallback;
}

const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

/**
 * The export card's state and its download. The file is fetched rather than
 * linked so a failure shows a message here instead of a JSON page.
 */
export function useExport() {
  const [months, setMonths] = useState<ExportMonths>(3);
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const timeZone = browserTimeZone();
  const range = exportRange(isoDay(new Date(), timeZone), months);

  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({ months: String(months), format });
      if (timeZone) params.set("tz", timeZone);
      const res = await fetch(`/api/export?${params}`);
      if (!res.ok) throw new Error(`Export failed: ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileNameFrom(res.headers.get("Content-Disposition"), `walleto.${format}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return { months, setMonths, format, setFormat, range, busy, failed, download };
}
