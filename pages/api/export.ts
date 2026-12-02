import type { NextApiRequest, NextApiResponse } from "next";
import auth0 from "../../lib/auth0";
import admin from "../../firebase/admin";
import { requestLocale } from "../../i18n/locale";
import { translate } from "../../helpers/i18n";
import { toCsv } from "../../utils/csv";
import { buildXlsx } from "../../utils/xlsx";
import { EXPORT_MESSAGES } from "../../features/export/messages";
import {
  exportFileName,
  exportRange,
  isExportFormat,
  isExportMonths,
  isoDay,
} from "../../features/export/helpers/range";
import {
  activityTable,
  planTable,
  toCsvRows,
  type ExportLookups,
} from "../../features/export/helpers/tables";
import type { RecurrentTransaction, Transaction } from "../../types";

const CONTENT_TYPE = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * The owner's finances as a file: GET ?months=3|6|12&format=csv|xlsx&tz=<IANA zone>.
 * Only the caller's own documents are read. Headers and labels follow the
 * interface language (the locale cookie); `tz` says which calendar day each
 * row falls on, so the range and the dates match what the app shows.
 */
export default auth0.withApiAuthRequired(async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await auth0.getSession(req, res);
  if (!session?.user?.sub) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const userId = session.user.sub;

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const months = Number(first(req.query.months));
  const format = first(req.query.format) ?? "";
  if (!isExportMonths(months) || !isExportFormat(format)) {
    return res.status(400).json({ error: "Choose 3, 6 or 12 months and csv or xlsx" });
  }
  const timeZone = first(req.query.tz);
  const language = requestLocale(req);
  const range = exportRange(isoDay(new Date(), timeZone), months);

  const db = admin.firestore();
  const mine = (collection: string) =>
    db.collection(collection).where("userId", "==", userId).get();
  const docs = <T>(snap: FirebaseFirestore.QuerySnapshot) =>
    snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);

  try {
    const [txSnap, catSnap, tagSnap, methodSnap, accountSnap, planSnap] = await Promise.all([
      mine("transactions"),
      mine("categories"),
      mine("tags"),
      mine("paymentMethods"),
      mine("accounts"),
      format === "xlsx" ? mine("recurrentTransactions") : null,
    ]);
    const lookups: ExportLookups = {
      categories: docs(catSnap),
      tags: docs(tagSnap),
      methods: docs(methodSnap),
      accounts: docs(accountSnap),
    };
    const context = { language, timeZone };
    const activity = activityTable(docs<Transaction>(txSnap), lookups, range, context);

    const body =
      format === "csv"
        ? Buffer.from(toCsv(toCsvRows(activity)), "utf-8")
        : Buffer.from(
            buildXlsx([
              { name: translate(EXPORT_MESSAGES, language, "sheet.activity"), rows: activity },
              {
                name: translate(EXPORT_MESSAGES, language, "sheet.plan"),
                rows: planTable(docs<RecurrentTransaction>(planSnap!), lookups, context),
              },
            ])
          );

    res.setHeader("Content-Type", CONTENT_TYPE[format]);
    res.setHeader("Content-Disposition", `attachment; filename="${exportFileName(range, format)}"`);
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).send(body);
  } catch (err) {
    console.error("export failed:", err);
    return res.status(500).json({ error: "Export failed" });
  }
});
