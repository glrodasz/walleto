/** @jest-environment node */
import type { ExchangeRates } from "./fx";

// A tiny in-memory Firestore shared by every copy of the module under test,
// so "another serverless instance" is just a second import of the helper.
const store = {
  rates: new Map<string, ExchangeRates>(),
  lease: undefined as { nextAttemptAt: number } | undefined,
  failing: false,
  transactions: Promise.resolve() as Promise<unknown>,
};

function guard() {
  if (store.failing) throw new Error("firestore unavailable");
}

jest.mock("../firebase/admin", () => {
  const leaseRef = {
    set: async (data: { nextAttemptAt: number }) => {
      guard();
      store.lease = data;
    },
  };
  const firestore = () => ({
    collection: (name: string) =>
      name === "ratesMeta"
        ? { doc: () => leaseRef }
        : {
            doc: (id: string) => ({
              set: async (data: ExchangeRates) => {
                guard();
                store.rates.set(id, data);
              },
            }),
            orderBy: jest.fn().mockReturnThis(),
            limit: jest.fn().mockReturnThis(),
            get: async () => {
              guard();
              const newest = [...store.rates.keys()].sort().pop();
              return newest
                ? { empty: false, docs: [{ data: () => store.rates.get(newest) }] }
                : { empty: true, docs: [] };
            },
          },
    // Transactions run one at a time, as Firestore guarantees for one document.
    runTransaction: (fn: (tx: unknown) => Promise<unknown>) => {
      const run = store.transactions.then(() => {
        guard();
        return fn({
          get: async () => ({ data: () => store.lease }),
          set: (_ref: unknown, data: { nextAttemptAt: number }) => {
            store.lease = data;
          },
        });
      });
      store.transactions = run.catch(() => undefined);
      return run;
    },
  });
  return {
    __esModule: true,
    default: {
      firestore: Object.assign(firestore, { FieldPath: { documentId: () => "__name__" } }),
    },
  };
});

import { serverExchangeRates, _resetRatesCacheForTests } from "./exchangeRates";

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse("2026-12-15T10:00:00.000Z");
const RATES = { EUR: 0.9, MXN: 17, GBP: 0.8, SEK: 10, CHF: 0.95, JPY: 150, COP: 4000 };

function snapshot(fetchedAt: string, cop = 4000): ExchangeRates {
  return { base: "USD", rates: { USD: 1, ...RATES, COP: cop }, fetchedAt };
}

const fetchMock = jest.fn();

function upstreamOk(cop = 4000) {
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, base: "USD", rates: { ...RATES, COP: cop } }),
  });
}

function upstreamFails(status: number, body: unknown) {
  fetchMock.mockResolvedValue({ ok: false, status, json: async () => body });
}

function advance(ms: number) {
  jest.setSystemTime(Date.now() + ms);
}

const originalKey = process.env.EXCHANGE_RATES_API_KEY;
let errorSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  _resetRatesCacheForTests();
  store.rates.clear();
  store.lease = undefined;
  store.failing = false;
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  process.env.EXCHANGE_RATES_API_KEY = "secret";
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

afterAll(() => {
  process.env.EXCHANGE_RATES_API_KEY = originalKey;
});

describe("serverExchangeRates cache order", () => {
  it("total miss: calls upstream once, mirrors the snapshot and books the next 12h", async () => {
    upstreamOk();

    const result = await serverExchangeRates();

    expect(result?.stale).toBe(false);
    expect(result?.fx.rates.COP).toBe(4000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "https://api.apilayer.com/exchangerates_data/latest?symbols="
    );
    expect(fetchMock.mock.calls[0][1]).toEqual({ headers: { apikey: "secret" } });
    expect(store.rates.get("2026-12-15")?.rates.COP).toBe(4000);
    expect(store.lease?.nextAttemptAt).toBe(NOW + 12 * HOUR);
  });

  it("memory hit: the second call touches neither Firestore nor upstream", async () => {
    upstreamOk();
    await serverExchangeRates();
    store.failing = true;

    const result = await serverExchangeRates();

    expect(result?.stale).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("Firestore hit: a cold instance serves a snapshot under 12h old without calling upstream", async () => {
    store.rates.set("2026-12-14", snapshot("2026-12-14T23:00:00.000Z", 4100));

    const result = await serverExchangeRates();

    expect(result).toEqual({ fx: snapshot("2026-12-14T23:00:00.000Z", 4100), stale: false });
    expect(fetchMock).not.toHaveBeenCalled();

    // Now in memory: Firestore is not asked again.
    store.failing = true;
    expect((await serverExchangeRates())?.stale).toBe(false);
  });

  it("refreshes from upstream once the Firestore snapshot is older than 12h", async () => {
    store.rates.set("2026-12-14", snapshot("2026-12-14T20:00:00.000Z", 4100));
    upstreamOk(4200);

    const result = await serverExchangeRates();

    expect(result?.stale).toBe(false);
    expect(result?.fx.rates.COP).toBe(4200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns null when there is no key, no cache and no snapshot", async () => {
    delete process.env.EXCHANGE_RATES_API_KEY;

    expect(await serverExchangeRates()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("serverExchangeRates upstream errors", () => {
  beforeEach(() => {
    store.rates.set("2026-12-13", snapshot("2026-12-13T08:00:00.000Z", 3900));
  });

  it("401 with the gateway body: serves the last snapshot stale and logs the request_id", async () => {
    upstreamFails(401, { message: "Unauthorized", request_id: "req-401" });

    const result = await serverExchangeRates();

    expect(result).toEqual({ fx: snapshot("2026-12-13T08:00:00.000Z", 3900), stale: true });
    expect(errorSpy).toHaveBeenCalledWith(
      "[currencies] upstream fetch failed:",
      { status: 401, requestId: "req-401" },
      expect.any(Error)
    );
  });

  it("429 with a gateway message and no APILayer code: stale, and no new call for 12h on any instance", async () => {
    upstreamFails(429, { message: "wording not final", request_id: "req-429" });

    expect((await serverExchangeRates())?.stale).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith(
      "[currencies] upstream fetch failed:",
      { status: 429, requestId: "req-429" },
      expect.any(Error)
    );
    expect(store.lease?.nextAttemptAt).toBe(NOW + 12 * HOUR);

    upstreamOk();
    advance(11 * HOUR);
    expect((await serverExchangeRates())?.stale).toBe(true);
    _resetRatesCacheForTests(); // a cold start elsewhere
    expect((await serverExchangeRates())?.stale).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    advance(HOUR);
    expect((await serverExchangeRates())?.stale).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("429 without request_id or JSON body is handled the same way", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => {
        throw new SyntaxError("not json");
      },
    });

    expect((await serverExchangeRates())?.stale).toBe(true);
    expect(store.lease?.nextAttemptAt).toBe(NOW + 12 * HOUR);
  });

  it("5xx: stale fallback, one attempt only, and the next one waits an hour", async () => {
    upstreamFails(503, { message: "Service Unavailable" });

    expect((await serverExchangeRates())?.stale).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    advance(59 * 60 * 1000);
    _resetRatesCacheForTests();
    expect((await serverExchangeRates())?.stale).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    upstreamOk();
    advance(60 * 1000);
    _resetRatesCacheForTests();
    expect((await serverExchangeRates())?.stale).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("failures in a row wait longer each time: 1h, 2h, 4h, 8h, then 12h", async () => {
    upstreamFails(503, { message: "Service Unavailable" });

    const waits: number[] = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      const before = Date.now();
      await serverExchangeRates();
      const wait = (store.lease?.nextAttemptAt ?? 0) - before;
      waits.push(wait / HOUR);
      advance(wait);
      _resetRatesCacheForTests();
    }
    expect(waits).toEqual([1, 2, 4, 8, 12, 12]);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("a success after failures starts the count again", async () => {
    upstreamFails(503, { message: "Service Unavailable" });
    await serverExchangeRates();
    advance(HOUR);
    _resetRatesCacheForTests();
    await serverExchangeRates();
    expect((store.lease as { failures?: number } | undefined)?.failures).toBe(2);

    upstreamOk();
    advance(2 * HOUR);
    _resetRatesCacheForTests();
    expect((await serverExchangeRates())?.stale).toBe(false);
    expect((store.lease as { failures?: number } | undefined)?.failures).toBeUndefined();
  });

  it("a network failure also falls back to the stale snapshot", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    expect(await serverExchangeRates()).toEqual({
      fx: snapshot("2026-12-13T08:00:00.000Z", 3900),
      stale: true,
    });
  });

  it("while stale, Firestore is re-read at most every 5 minutes", async () => {
    upstreamFails(503, {});
    await serverExchangeRates();

    // Another instance refreshed meanwhile.
    store.rates.set("2026-12-15", snapshot("2026-12-15T10:01:00.000Z", 4300));
    advance(4 * 60 * 1000);
    expect((await serverExchangeRates())?.fx.rates.COP).toBe(3900);

    advance(60 * 1000);
    const result = await serverExchangeRates();
    expect(result?.stale).toBe(false);
    expect(result?.fx.rates.COP).toBe(4300);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("with Firestore down too, this instance still serves its memory copy and rations upstream", async () => {
    upstreamOk();
    await serverExchangeRates();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    store.failing = true;
    upstreamFails(500, {});
    advance(13 * HOUR);
    expect((await serverExchangeRates())?.stale).toBe(true);
    advance(30 * 60 * 1000);
    expect((await serverExchangeRates())?.stale).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("serverExchangeRates concurrency", () => {
  it("N simultaneous calls on one instance produce a single upstream call", async () => {
    upstreamOk();

    const results = await Promise.all(Array.from({ length: 20 }, () => serverExchangeRates()));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r?.stale === false && r.fx.rates.COP === 4000)).toBe(true);
  });

  it("simultaneous cold instances produce a single upstream call between them", async () => {
    store.rates.set("2026-12-13", snapshot("2026-12-13T08:00:00.000Z", 3900));
    upstreamOk();

    const instances = Array.from({ length: 5 }, () => {
      let load!: typeof serverExchangeRates;
      jest.isolateModules(() => {
        load = require("./exchangeRates").serverExchangeRates;
      });
      return load;
    });
    const results = await Promise.all(instances.map((load) => load()));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r?.stale === false)).toHaveLength(1);
    // The others serve the last snapshot until their next Firestore re-check.
    expect(results.filter((r) => r?.stale === true)).toHaveLength(4);
  });

  it("at most one upstream call per 12h across cold starts", async () => {
    upstreamOk();
    for (let hour = 0; hour < 12; hour++) {
      _resetRatesCacheForTests();
      expect((await serverExchangeRates())?.stale).toBe(false);
      advance(HOUR - 1);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
