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
let cache: ExchangeRates | null = null;

/** Test hook — module-level cache would otherwise leak between test cases. */
export function _resetRatesCacheForTests() {
  cache = null;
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
      .orderBy(admin.firestore.FieldPath.documentId(), "desc")
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as ExchangeRates;
  } catch (err) {
    console.warn("[currencies] failed to read mirrored rates:", err);
    return null;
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

/**
 * Server only. Today's rates: a 12h in-memory cache, then the upstream API
 * (mirrored to Firestore once fetched), then the newest mirrored snapshot —
 * marked stale, so aggregates stay convertible. Null when there is nothing.
 */
export async function serverExchangeRates(): Promise<ServerRates | null> {
  if (cache && Date.now() - Date.parse(cache.fetchedAt) < CACHE_TTL_MS) {
    return { fx: cache, stale: false };
  }

  const apiKey = process.env.EXCHANGE_RATES_API_KEY;
  if (apiKey) {
    try {
      const fresh = await fetchUpstream(apiKey);
      cache = fresh;
      await mirrorToFirestore(fresh);
      return { fx: fresh, stale: false };
    } catch (err) {
      console.error("[currencies] upstream fetch failed:", err);
    }
  } else {
    console.error("[currencies] EXCHANGE_RATES_API_KEY is not set");
  }

  const mirrored = cache ?? (await latestMirroredRates());
  return mirrored ? { fx: mirrored, stale: true } : null;
}
