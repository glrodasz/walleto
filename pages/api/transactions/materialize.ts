import type { NextApiRequest, NextApiResponse } from "next";
import auth0 from "../../../lib/auth0";
import admin from "../../../firebase/admin";
import {
  materializeOccurrences,
  occurrenceToTransaction,
} from "../../../helpers/materializeOccurrences";
import { backfillMonths } from "../../../helpers/scheduleAnchor";
import type { RecurrentTransaction } from "../../../types";

const BATCH_LIMIT = 450;

/**
 * Materializes every active recurrent item's past occurrences into the
 * transactions collection as PAID docs. Recurring items are backfilled at
 * most `backfillMonths(frequency)` (longer for sparser cadences); a ONE_TIME item is always written, however old, since
 * it has exactly one occurrence and skipping it would lose the purchase.
 * Deterministic ids ({itemId}_{date}) make the whole operation idempotent:
 * existing docs — including ones the user has since edited or SKIPPED — are
 * left untouched.
 */
export default auth0.withApiAuthRequired(async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await auth0.getSession(req, res);
  if (!session?.user?.sub) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const userId = session.user.sub;

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const db = admin.firestore();
  const now = new Date();
  // Built from y/m/d rather than setMonth(): on the 29th–31st, setMonth
  // overflows into the following month and silently shortens the window.
  const windowStart = (item: RecurrentTransaction) =>
    new Date(now.getFullYear(), now.getMonth() - backfillMonths(item.frequency), 1);

  const itemsSnap = await db
    .collection("recurrentTransactions")
    .where("userId", "==", userId)
    .where("active", "==", true)
    .get();

  // An item already checked up to `materializedThrough` only needs what came
  // after it; without the mark (new item, changed schedule) the whole window.
  const from = (item: RecurrentTransaction) => {
    const start = item.frequency === "ONE_TIME" ? item.startDate.toDate() : windowStart(item);
    const through = item.materializedThrough?.toDate();
    return through && through > start ? through : start;
  };

  const pending: { ref: FirebaseFirestore.DocumentReference; doc: Record<string, unknown> }[] = [];
  const toMark: FirebaseFirestore.DocumentReference[] = [];
  for (const d of itemsSnap.docs) {
    const item = { id: d.id, ...d.data() } as RecurrentTransaction;
    const occurrences = materializeOccurrences(item, from(item), now);
    if (occurrences.length > 0 || !item.materializedThrough) toMark.push(d.ref);
    for (const occ of occurrences) {
      pending.push({
        ref: db.collection("transactions").doc(occ.id),
        doc: {
          ...occurrenceToTransaction(item, occ.occurredAt),
          occurredAt: admin.firestore.Timestamp.fromDate(occ.occurredAt),
          status: "PAID",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        },
      });
    }
  }

  // Marked last: a run that fails midway leaves the items unmarked and the
  // next one checks them again.
  const markChecked = async () => {
    const mark = { materializedThrough: admin.firestore.Timestamp.fromDate(now) };
    for (let i = 0; i < toMark.length; i += BATCH_LIMIT) {
      const batch = db.batch();
      for (const ref of toMark.slice(i, i + BATCH_LIMIT)) batch.update(ref, mark);
      await batch.commit();
    }
  };

  if (pending.length === 0) {
    await markChecked();
    return res.status(200).json({ created: 0, existing: 0 });
  }

  // Only write docs that don't exist yet — never clobber user edits.
  const existingIds = new Set<string>();
  for (let i = 0; i < pending.length; i += BATCH_LIMIT) {
    const chunk = pending.slice(i, i + BATCH_LIMIT);
    const snaps = await db.getAll(...chunk.map((p) => p.ref));
    for (const snap of snaps) {
      if (snap.exists) existingIds.add(snap.ref.id);
    }
  }

  const missing = pending.filter((p) => !existingIds.has(p.ref.id));
  for (let i = 0; i < missing.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const p of missing.slice(i, i + BATCH_LIMIT)) {
      batch.set(p.ref, p.doc);
    }
    await batch.commit();
  }
  await markChecked();

  return res.status(200).json({ created: missing.length, existing: existingIds.size });
});
