import { z } from "zod";
import admin from "../firebase/admin";
import { request } from "../utils/request";
import { CURRENCIES } from "../constants";
import type { ExchangeRates } from "./fx";

const SYMBOLS = CURRENCIES.filter((c) => c !== "USD");

const UpstreamSchema = z.object({
  rates: z.record(z.string(), z.number().positive()),
});

const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
/** After a failed upstream call (other than a 429), nobody calls again for this long. */
const FAILURE_PAUSE_MS = 60 * 60 * 1000;
/** While serving a stale snapshot, Firestore is asked again at most this often. */
const STALE_RECHECK_MS = 5 * 60 * 1000;

let cache: ExchangeRates | null = null;
let inflight: Promise<ServerRates | null> | null = null;
let staleRecheckAt = 0;
let nextUpstreamAttemptAt = 0;

/** Test hook — module-level cache would otherwise leak between test cases. */
export function _resetRatesCacheForTests() {
  cache = null;
  inflight = null;
  staleRecheckAt = 0;
  nextUpstreamAttemptAt = 0;
}

function isFresh(fx: ExchangeRates): boolean {
  return Date.now() - Date.parse(fx.fetchedAt) < CACHE_TTL_MS;
}

function toDateKey(iso: string): string {
  return iso.slice(0, 10);
}

async function mirrorToFirestore(fx: ExchangeRates) {
  try {
    await admin
      .firestore()
      .collection("rates")
      .doc(toDateKey(fx.fetchedAt))
      .set(fx, { merge: true });
  } catch (err) {
    // The mirror is a fallback store, never worth failing the request over.
    console.warn("[currencies] failed to mirror rates:", err);
  }
}

async function latestMirroredRates(): Promise<ExchangeRates | null> {
  try {
    const snap = await admin
      .firestore()
      .collection("rates")
      // By the field, not the document id: a newest-first read by id needs an
      // index of its own, one by a field is served by the automatic ones.
      .orderBy("fetchedAt", "desc")
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as ExchangeRates;
  } catch (err) {
    console.warn("[currencies] failed to read mirrored rates:", err);
    return null;
  }
}

/**
 * The wait after a failed call doubles with each failure in a row (1h, 2h, 4h,
 * 8h, then 12h), so an outage that lasts days can't spend the monthly quota.
 */
export function failurePauseMs(failuresInARow: number): number {
  return Math.min(CACHE_TTL_MS, FAILURE_PAUSE_MS * 2 ** Math.max(0, failuresInARow));
}

function upstreamLeaseRef() {
  // Outside "rates": that collection is read newest-first by document id.
  return admin.firestore().collection("ratesMeta").doc("upstreamLease");
}

/**
 * The lease is what keeps every serverless instance to one upstream call per
 * window: a transaction lets a single instance through and books the next
 * allowed attempt. If Firestore can't answer, this instance's own timer decides.
 */
async function claimUpstreamLease(): Promise<boolean> {
  try {
    const ref = upstreamLeaseRef();
    return await admin.firestore().runTransaction(async (tx) => {
      const lease = (await tx.get(ref)).data();
      const nextAttemptAt = lease?.nextAttemptAt;
      if (typeof nextAttemptAt === "number" && nextAttemptAt > Date.now()) return false;
      // Booked as if this attempt will fail; a success or a 429 rewrites it.
      const failures = typeof lease?.failures === "number" ? lease.failures : 0;
      tx.set(ref, { nextAttemptAt: Date.now() + failurePauseMs(failures), failures: failures + 1 });
      return true;
    });
  } catch (err) {
    console.warn("[currencies] failed to claim the upstream lease:", err);
    return true;
  }
}

async function holdUpstreamLease(ms: number) {
  nextUpstreamAttemptAt = Date.now() + ms;
  try {
    await upstreamLeaseRef().set({ nextAttemptAt: nextUpstreamAttemptAt });
  } catch (err) {
    console.warn("[currencies] failed to extend the upstream lease:", err);
  }
}

async function fetchUpstream(apiKey: string): Promise<ExchangeRates> {
  const url = `https://api.apilayer.com/exchangerates_data/latest?symbols=${SYMBOLS.join(",")}&base=USD`;
  const raw = await request<unknown>(url, { headers: { apikey: apiKey } });
  const parsed = UpstreamSchema.parse(raw);

  const rates = { USD: 1 } as ExchangeRates["rates"];
  for (const symbol of SYMBOLS) {
    const rate = parsed.rates[symbol];
    if (typeof rate !== "number") {
      throw new Error(`Upstream response missing rate for ${symbol}`);
    }
    rates[symbol] = rate;
  }

  return { base: "USD", rates, fetchedAt: new Date().toISOString() };
}

export interface ServerRates {
  fx: ExchangeRates;
  /** Served from an expired cache or the Firestore mirror: upstream was unavailable. */
  stale: boolean;
}

async function refreshRates(): Promise<ServerRates | null> {
  const mirrored = await latestMirroredRates();
  if (mirrored && isFresh(mirrored)) {
    cache = mirrored;
    return { fx: mirrored, stale: false };
  }

  const apiKey = process.env.EXCHANGE_RATES_API_KEY;
  if (!apiKey) {
    console.error("[currencies] EXCHANGE_RATES_API_KEY is not set");
  } else if (Date.now() >= nextUpstreamAttemptAt && (await claimUpstreamLease())) {
    nextUpstreamAttemptAt = Date.now() + FAILURE_PAUSE_MS;
    try {
      const fresh = await fetchUpstream(apiKey);
      cache = fresh;
      await mirrorToFirestore(fresh);
      await holdUpstreamLease(CACHE_TTL_MS);
      return { fx: fresh, stale: false };
    } catch (err) {
      const { status, requestId } = err as { status?: number; requestId?: string };
      console.error("[currencies] upstream fetch failed:", { status, requestId }, err);
      // Quota or rate limit: asking again only burns the monthly allowance.
      if (status === 429) await holdUpstreamLease(CACHE_TTL_MS);
    }
  }

  const fallback = mirrored ?? cache;
  if (!fallback) return null;
  cache = fallback;
  staleRecheckAt = Date.now() + STALE_RECHECK_MS;
  return { fx: fallback, stale: true };
}

/**
 * Server only. Today's rates, in order: the 12h in-memory cache, the Firestore
 * mirror when its newest snapshot is under 12h old, the upstream API (one call
 * per 12h across all instances, mirrored once fetched), then the newest
 * snapshot there is — marked stale, so aggregates stay convertible. Null when
 * there is nothing. Concurrent callers share one refresh.
 */
export async function serverExchangeRates(): Promise<ServerRates | null> {
  if (cache && isFresh(cache)) return { fx: cache, stale: false };
  if (cache && Date.now() < staleRecheckAt) return { fx: cache, stale: true };

  if (!inflight) {
    inflight = refreshRates().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}
