import { act, renderHook } from "@testing-library/react";
import { fileNameFrom, useExport } from "./useExport";

describe("fileNameFrom", () => {
  it("reads the server's file name", () => {
    expect(fileNameFrom('attachment; filename="walleto-a-b.csv"', "x")).toBe("walleto-a-b.csv");
  });

  it("falls back when there is none", () => {
    expect(fileNameFrom(null, "walleto.csv")).toBe("walleto.csv");
  });
});

describe("useExport", () => {
  const createObjectURL = jest.fn(() => "blob:1");
  const revokeObjectURL = jest.fn();

  beforeEach(() => {
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it("starts on 3 months as CSV, from the 1st of a month", () => {
    const { result } = renderHook(() => useExport());
    expect(result.current.months).toBe(3);
    expect(result.current.format).toBe("csv");
    expect(result.current.range.from).toMatch(/^\d{4}-\d{2}-01$/);
  });

  it("asks for the chosen period and format and saves the file", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["x"]),
      headers: new Headers({ "Content-Disposition": 'attachment; filename="w.xlsx"' }),
    });
    const { result } = renderHook(() => useExport());
    act(() => {
      result.current.setMonths(12);
      result.current.setFormat("xlsx");
    });
    await act(() => result.current.download());
    const url = (global.fetch as jest.Mock).mock.calls[0][0] as string;
    expect(url).toMatch(/^\/api\/export\?months=12&format=xlsx/);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:1");
    expect(result.current.failed).toBe(false);
    expect(result.current.busy).toBe(false);
  });

  it("says so when the server fails", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });
    const { result } = renderHook(() => useExport());
    await act(() => result.current.download());
    expect(result.current.failed).toBe(true);
    expect(result.current.busy).toBe(false);
  });
});
