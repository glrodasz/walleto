import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useUser } from "@auth0/nextjs-auth0/client";
import { db } from "../firebase/client";
import { useFirebaseAuth } from "./useFirebaseAuth";
import { pickBooleans, useOptimisticPatches } from "./useOptimisticPatches";
import type { Domain, RecurrentTransaction } from "../types";
import type {
  RecurrentTransactionConvert,
  RecurrentTransactionInput,
  RecurrentTransactionUpdate,
} from "../schemas";

export function useRecurrentTransactions(domain?: Domain) {
  const { user } = useUser();
  const { ready } = useFirebaseAuth();
  const [allItems, setItems] = useState<RecurrentTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!ready || !user?.sub) return;

    // Every caller listens to the same query, whatever its domain, and
    // filters in memory: the SDK shares one listener between identical
    // queries, so a page that needs five domains reads each item once.
    const q = query(
      collection(db, "recurrentTransactions"),
      where("userId", "==", user.sub),
      where("active", "==", true)
    );
    return onSnapshot(
      q,
      (snap) => {
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as RecurrentTransaction));
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.error("useRecurrentTransactions onSnapshot error:", err);
        setError(err instanceof Error ? err : new Error(String(err)));
        setLoading(false);
      }
    );
  }, [ready, user?.sub]);

  const items = useMemo(
    () => (domain ? allItems.filter((i) => i.domain === domain) : allItems),
    [allItems, domain]
  );

  const create = async (input: RecurrentTransactionInput): Promise<string> => {
    const res = await fetch("/api/recurrent-transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(await res.text());
    const { id } = (await res.json()) as { id: string };
    return id;
  };

  // A flipped flag (hidden, essential…) shows at tap time, not when the
  // listener catches up — see useOptimisticPatches.
  const optimistic = useOptimisticPatches(items);

  const update = (id: string, patch: RecurrentTransactionUpdate) =>
    optimistic.apply(id, pickBooleans(patch), () => updateRecurrentItem(id, patch));

  const remove = async (id: string) => {
    const res = await fetch(`/api/recurrent-transactions/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error(await res.text());
  };

  return { items: optimistic.docs, loading, error, create, update, remove };
}

/**
 * Pays one occurrence at the materializer's deterministic id: `occurredAt`
 * when given (the Plan row that was tapped), else the item's current
 * nextOccurrence (the dashboard's upcoming list). Standalone: both call it.
 */
export async function markItemPaid(id: string, occurredAt?: Date): Promise<void> {
  const res = await fetch(`/api/recurrent-transactions/${id}/mark-paid`, {
    method: "POST",
    ...(occurredAt
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ occurredAt: occurredAt.toISOString() }),
        }
      : {}),
  });
  if (!res.ok) throw new Error(await res.text());
}

/** Partial update without subscribing — for pages that only need to flip a flag. */
export async function updateRecurrentItem(
  id: string,
  patch: RecurrentTransactionUpdate
): Promise<void> {
  const res = await fetch(`/api/recurrent-transactions/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(await res.text());
}

/**
 * "This pays off a debt": moves an expense item and every payment it wrote
 * into the DEBT domain. Its own route because the domain is otherwise
 * immutable; call it before any PATCH that names a debt category or account.
 */
export async function convertItem(id: string, body: RecurrentTransactionConvert): Promise<void> {
  const res = await fetch(`/api/recurrent-transactions/${id}/convert`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await res.text());
}
