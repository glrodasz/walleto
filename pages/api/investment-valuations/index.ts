import type { NextApiRequest, NextApiResponse } from "next";
import auth0 from "../../../lib/auth0";
import admin from "../../../firebase/admin";
import { atDocumentCap, documentCapError } from "../../../helpers/documentCaps";
import { InvestmentValuationInputSchema } from "../../../schemas";

export default auth0.withApiAuthRequired(async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await auth0.getSession(req, res);
  if (!session?.user?.sub) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const userId = session.user.sub;
  const db = admin.firestore();

  if (req.method === "POST") {
    const parsed = InvestmentValuationInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    if (await atDocumentCap(db, "investmentValuations", userId)) {
      return res.status(409).json({ error: documentCapError("investmentValuations") });
    }
    const { accountId, categoryId, asOf, gainPct, value, costBasis, currency, note } = parsed.data;

    // An account must exist and be the caller's; its domain is the record's.
    // Without one the valuation is the domain's "No account" bucket.
    let domain = parsed.data.domain;
    if (accountId) {
      const accSnap = await db.collection("accounts").doc(accountId).get();
      if (!accSnap.exists) {
        return res.status(400).json({ error: "Account not found" });
      }
      const acc = accSnap.data()!;
      if (acc.userId !== userId) {
        return res.status(400).json({ error: "Account not found" });
      }
      domain = acc.domain;
    }

    // The category the gain is filed under must be the caller's, and must
    // belong to the same domain — a contribution's category and a gain's are
    // the same list.
    if (categoryId) {
      const catSnap = await db.collection("categories").doc(categoryId).get();
      if (!catSnap.exists) {
        return res.status(400).json({ error: "Category not found" });
      }
      const cat = catSnap.data()!;
      if (cat.userId !== userId) {
        return res.status(400).json({ error: "Category not found" });
      }
      if (cat.domain !== domain) {
        return res.status(400).json({ error: "Category belongs to another domain" });
      }
    }

    const ref = await db.collection("investmentValuations").add({
      userId,
      domain,
      ...(accountId ? { accountId } : {}),
      ...(categoryId ? { categoryId } : {}),
      asOf: admin.firestore.Timestamp.fromDate(new Date(asOf)),
      gainPct,
      value,
      costBasis,
      currency,
      ...(note ? { note } : {}),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.status(201).json({ id: ref.id });
  }

  res.setHeader("Allow", "POST");
  return res.status(405).json({ error: "Method not allowed" });
});
