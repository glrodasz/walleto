import type { NextApiRequest, NextApiResponse } from "next";
import auth0 from "../../../lib/auth0";
import admin from "../../../firebase/admin";
import { TransactionUpdateSchema } from "../../../schemas";
import { isAccountDomain } from "../../../helpers/accounts";
import { bandError } from "../../../helpers/variable";

export default auth0.withApiAuthRequired(async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await auth0.getSession(req, res);
  if (!session?.user?.sub) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const userId = session.user.sub;
  const { id } = req.query;

  if (typeof id !== "string") {
    return res.status(400).json({ error: "Invalid id" });
  }

  const db = admin.firestore();
  const ref = db.collection("transactions").doc(id);
  const snap = await ref.get();

  if (!snap.exists) {
    return res.status(404).json({ error: "Not found" });
  }
  const existing = snap.data()!;
  if (existing.userId !== userId) {
    return res.status(404).json({ error: "Not found" });
  }

  if (req.method === "PATCH") {
    const parsed = TransactionUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const {
      status,
      categoryId,
      accountId,
      name,
      amount,
      amountFloor,
      keepVariable,
      currency,
      occurredAt,
      chargedAmount,
      chargedCurrency,
      paymentMethodId,
      tags,
      note,
      direction,
    } = parsed.data;

    if (direction && !isAccountDomain(existing.domain)) {
      return res.status(400).json({ error: "Direction only applies to accounts" });
    }

    // The charged pair must still differ from the doc's own currency —
    // whichever of the two this patch leaves in place.
    const nextCurrency = currency ?? existing.currency;
    const nextCharged = chargedCurrency === undefined ? existing.chargedCurrency : chargedCurrency;
    if (nextCharged && nextCharged === nextCurrency) {
      return res.status(400).json({ error: "chargedCurrency must differ from currency" });
    }

    // The band as this patch leaves it: null confirms the row, undefined keeps it.
    const nextFloor = amountFloor === undefined ? existing.amountFloor : (amountFloor ?? undefined);
    const band = bandError({
      domain: existing.domain,
      amount: amount ?? existing.amount,
      amountFloor: nextFloor,
      chargedAmount:
        chargedAmount === undefined ? existing.chargedAmount : (chargedAmount ?? undefined),
    });
    if (band) {
      return res.status(400).json({ error: band });
    }
    if (keepVariable && nextFloor === undefined) {
      return res.status(400).json({ error: "Only a variable amount can stay variable" });
    }
    const confirming = amountFloor === null && existing.amountFloor !== undefined;

    if (categoryId) {
      const catSnap = await db.collection("categories").doc(categoryId).get();
      if (!catSnap.exists) {
        return res.status(400).json({ error: "Category not found" });
      }
      const cat = catSnap.data()!;
      if (cat.userId !== userId) {
        return res.status(400).json({ error: "Category not found" });
      }
      if (cat.domain !== existing.domain) {
        return res.status(400).json({ error: "Category domain mismatch" });
      }
    }

    if (paymentMethodId) {
      const pmSnap = await db.collection("paymentMethods").doc(paymentMethodId).get();
      if (!pmSnap.exists) {
        return res.status(400).json({ error: "Payment method not found" });
      }
      if (pmSnap.data()?.userId !== userId) {
        return res.status(400).json({ error: "Payment method not found" });
      }
    }

    // And the account, when one is supplied: the caller's, in the same domain.
    if (accountId) {
      const accSnap = await db.collection("accounts").doc(accountId).get();
      if (!accSnap.exists) {
        return res.status(400).json({ error: "Account not found" });
      }
      const acc = accSnap.data()!;
      if (acc.userId !== userId) {
        return res.status(400).json({ error: "Account not found" });
      }
      if (acc.domain !== existing.domain) {
        return res.status(400).json({ error: "Account domain mismatch" });
      }
    }

    // Tags must be the caller's; unknown ids would never resolve to a name.
    if (tags && tags.length > 0) {
      const tagRefs = Array.from(new Set(tags)).map((t) => db.collection("tags").doc(t));
      const tagSnaps = await db.getAll(...tagRefs);
      if (tagSnaps.some((s) => !s.exists)) {
        return res.status(400).json({ error: "Tag not found" });
      }
      if (tagSnaps.some((s) => s.data()?.userId !== userId)) {
        return res.status(400).json({ error: "Tag not found" });
      }
    }

    const del = admin.firestore.FieldValue.delete();
    await ref.update({
      ...(status ? { status } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(accountId !== undefined ? { accountId: accountId ?? del } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(amount !== undefined ? { amount } : {}),
      ...(amountFloor !== undefined ? { amountFloor: amountFloor ?? del } : {}),
      // Confirming answers the question for good, so "keep it variable" goes with the band.
      ...(confirming
        ? { keepVariable: del, confirmedAt: admin.firestore.FieldValue.serverTimestamp() }
        : keepVariable !== undefined
          ? { keepVariable: keepVariable || del }
          : {}),
      ...(currency ? { currency } : {}),
      ...(occurredAt
        ? { occurredAt: admin.firestore.Timestamp.fromDate(new Date(occurredAt)) }
        : {}),
      ...(chargedAmount !== undefined ? { chargedAmount: chargedAmount ?? del } : {}),
      ...(chargedCurrency !== undefined ? { chargedCurrency: chargedCurrency ?? del } : {}),
      ...(paymentMethodId !== undefined ? { paymentMethodId: paymentMethodId ?? del } : {}),
      ...(tags !== undefined ? { tags: tags?.length ? Array.from(new Set(tags)) : del } : {}),
      ...(note !== undefined ? { note: note || del } : {}),
      // IN is the absence of the field, so both null and IN clear it.
      ...(direction !== undefined ? { direction: direction === "OUT" ? direction : del } : {}),
    });

    return res.status(200).json({ id });
  }

  if (req.method === "DELETE") {
    // SKIPPED is the soft delete: reads only surface PAID/PENDING, and the
    // deterministic materializer id keeps a skipped occurrence from coming back.
    await ref.update({ status: "SKIPPED" });
    return res.status(200).json({ id });
  }

  res.setHeader("Allow", "PATCH, DELETE");
  return res.status(405).json({ error: "Method not allowed" });
});
