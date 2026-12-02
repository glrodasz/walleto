import { exportFileName, exportRange, isExportFormat, isExportMonths, isoDay } from "./range";

describe("exportRange", () => {
  it("starts on the 1st, N whole months before this one", () => {
    expect(exportRange("2026-12-02", 3)).toEqual({ from: "2026-09-01", to: "2026-12-02" });
    expect(exportRange("2026-12-31", 6)).toEqual({ from: "2026-06-01", to: "2026-12-31" });
  });

  it("crosses into the previous year", () => {
    expect(exportRange("2026-02-15", 12)).toEqual({ from: "2025-02-01", to: "2026-02-15" });
  });
});

describe("isoDay", () => {
  const lateUtc = new Date("2026-11-30T23:00:00Z");

  it("reads the day in the owner's zone", () => {
    expect(isoDay(lateUtc, "Europe/Stockholm")).toBe("2026-12-01");
    expect(isoDay(lateUtc, "America/Bogota")).toBe("2026-11-30");
  });

  it("falls back to UTC for a missing or unknown zone", () => {
    expect(isoDay(lateUtc)).toBe("2026-11-30");
    expect(isoDay(lateUtc, "Mars/Olympus")).toBe("2026-11-30");
  });
});

describe("guards and names", () => {
  it("accepts only the offered periods and formats", () => {
    expect(isExportMonths(6)).toBe(true);
    expect(isExportMonths(5)).toBe(false);
    expect(isExportFormat("xlsx")).toBe(true);
    expect(isExportFormat("pdf")).toBe(false);
  });

  it("names the file after its range", () => {
    expect(exportFileName({ from: "2026-09-01", to: "2026-12-02" }, "csv")).toBe(
      "walleto-2026-09-01-2026-12-02.csv"
    );
  });
});
