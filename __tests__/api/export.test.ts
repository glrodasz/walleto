/** @jest-environment node */
import type { NextApiRequest, NextApiResponse } from "next";

const getSessionMock = jest.fn();
const collectionMock = jest.fn();

jest.mock("../../lib/auth0", () => ({
  __esModule: true,
  default: {
    withApiAuthRequired: (fn: unknown) => fn,
    getSession: (...args: unknown[]) => getSessionMock(...args),
  },
}));
jest.mock("../../firebase/admin", () => ({
  __esModule: true,
  default: { firestore: jest.fn(() => ({ collection: collectionMock })) },
}));

import handler from "../../pages/api/export";

const mockRes = () => {
  const res = {} as NextApiResponse;
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  res.setHeader = jest.fn().mockReturnValue(res);
  return res;
};

const ts = (iso: string) => ({ toDate: () => new Date(iso) });
const recent = new Date(Date.now() - 86_400_000).toISOString();

const DATA: Record<string, Record<string, unknown>[]> = {
  transactions: [
    {
      domain: "EXPENSE",
      categoryId: "c1",
      name: "Market",
      amount: 12.5,
      currency: "EUR",
      occurredAt: ts(recent),
      status: "PAID",
    },
  ],
  categories: [{ name: "Groceries" }],
  tags: [],
  paymentMethods: [],
  accounts: [],
  recurrentTransactions: [
    {
      domain: "EXPENSE",
      categoryId: "c1",
      name: "Rent",
      amount: 900,
      currency: "EUR",
      frequency: "MONTHLY",
      startDate: ts("2026-01-01T00:00:00Z"),
      active: true,
    },
  ],
};

const where = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  getSessionMock.mockResolvedValue({ user: { sub: "user1" } });
  collectionMock.mockImplementation((name: string) => ({
    where: where.mockImplementation(() => ({
      get: async () => ({
        docs: (DATA[name] ?? []).map((data, i) => ({
          id: name === "categories" ? "c1" : `${name}-${i}`,
          data: () => data,
        })),
      }),
    })),
  }));
});

const request = (query: Record<string, string>, cookie = "") =>
  ({ method: "GET", query, headers: { cookie } }) as unknown as NextApiRequest;

describe("GET /api/export", () => {
  it("returns 401 when unauthenticated", async () => {
    getSessionMock.mockResolvedValue(null);
    const res = mockRes();
    await handler(request({ months: "3", format: "csv" }), res);
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it("rejects other methods", async () => {
    const res = mockRes();
    await handler({ method: "POST", query: {}, headers: {} } as NextApiRequest, res);
    expect(res.status).toHaveBeenCalledWith(405);
  });

  it("rejects a period or format it doesn't offer", async () => {
    const res = mockRes();
    await handler(request({ months: "5", format: "csv" }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    const res2 = mockRes();
    await handler(request({ months: "3", format: "pdf" }), res2);
    expect(res2.status).toHaveBeenCalledWith(400);
  });

  it("sends the caller's activity as CSV in their language", async () => {
    const res = mockRes();
    await handler(request({ months: "3", format: "csv", tz: "UTC" }, "locale=es"), res);
    expect(where).toHaveBeenCalledWith("userId", "==", "user1");
    expect(collectionMock).not.toHaveBeenCalledWith("recurrentTransactions");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "text/csv; charset=utf-8");
    expect(res.setHeader).toHaveBeenCalledWith(
      "Content-Disposition",
      expect.stringMatching(
        /^attachment; filename="walleto-\d{4}-\d{2}-01-\d{4}-\d{2}-\d{2}\.csv"$/
      )
    );
    const csv = (res.send as jest.Mock).mock.calls[0][0].toString("utf-8");
    expect(csv).toContain("Fecha,Mes,Tipo");
    expect(csv).toContain("Gasto,,Market,Groceries,,12.5,,EUR");
  });

  it("adds the plan sheet to an Excel file", async () => {
    const res = mockRes();
    await handler(request({ months: "12", format: "xlsx" }), res);
    expect(collectionMock).toHaveBeenCalledWith("recurrentTransactions");
    expect(res.setHeader).toHaveBeenCalledWith(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const book = (res.send as jest.Mock).mock.calls[0][0].toString("utf-8");
    expect(book).toContain('<sheet name="Activity"');
    expect(book).toContain('<sheet name="Plan"');
    expect(book).toContain("Rent");
  });

  it("answers 500 when Firestore fails", async () => {
    collectionMock.mockImplementation(() => ({
      where: () => ({ get: async () => Promise.reject(new Error("down")) }),
    }));
    jest.spyOn(console, "error").mockImplementation(() => {});
    const res = mockRes();
    await handler(request({ months: "3", format: "csv" }), res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
});
