import type { NextApiRequest, NextApiResponse } from "next";
import auth0 from "../../../lib/auth0";
import admin from "../../../firebase/admin";
import { atDocumentCap, documentCapError } from "../../../helpers/documentCaps";
import { TransactionInputSchema } from "../../../schemas";
import { isAccountDomain } from "../../../helpers/accounts";
import { bandError } from "../../../helpers/variable";

export default auth0.withApiAuthRequired(async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await auth0.getSession(req, res);
  if (!session?.user?.sub) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const userId = session.user.sub;
  const db = admin.firestore();

  if (req.method === "POST") {
    const parsed = TransactionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    if (await atDocumentCap(db, "transactions", userId)) {
      return res.status(409).json({ error: documentCapError("transactions") });
    }
    const {
      domain,
      categoryId,
      accountId,
      name,
      amount,
      amountFloor,
      keepVariable,
      currency,
      chargedAmount,
      chargedCurrency,
      tags,
      note,
      paymentMethodId,
      occurredAt,
      status,
      direction,
    } = parsed.data;

    // Only money sitting somewhere can flow both ways.
    if (direction && !isAccountDomain(domain)) {
      return res.status(400).json({ error: "Direction only applies to accounts" });
    }

    const band = bandError({ domain, amount, amountFloor, chargedAmount });
    if (band) {
      return res.status(400).json({ error: band });
    }
    if (keepVariable && amountFloor === undefined) {
      return res.status(400).json({ error: "Only a variable amount can stay variable" });
    }

    const catSnap = await db.collection("categories").doc(categoryId).get();
    if (!catSnap.exists) {
      return res.status(400).json({ error: "Category not found" });
    }
    const cat = catSnap.data()!;
    if (cat.userId !== userId) {
      return res.status(400).json({ error: "Category not found" });
    }
    if (cat.domain !== domain) {
      return res.status(400).json({ error: "Category domain mismatch" });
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
      if (acc.domain !== domain) {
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

    const ref = await db.collection("transactions").add({
      userId,
      domain,
      categoryId,
      ...(accountId ? { accountId } : {}),
      name,
      amount,
      ...(amountFloor !== undefined ? { amountFloor } : {}),
      ...(keepVariable ? { keepVariable } : {}),
      currency,
      ...(chargedAmount !== undefined ? { chargedAmount } : {}),
      ...(chargedCurrency ? { chargedCurrency } : {}),
      ...(tags?.length ? { tags: Array.from(new Set(tags)) } : {}),
      ...(note ? { note } : {}),
      ...(paymentMethodId ? { paymentMethodId } : {}),
      occurredAt: admin.firestore.Timestamp.fromDate(new Date(occurredAt)),
      status: status ?? "PAID",
      ...(direction === "OUT" ? { direction } : {}),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.status(201).json({ id: ref.id });
  }

  res.setHeader("Allow", "POST");
  return res.status(405).json({ error: "Method not allowed" });
});
