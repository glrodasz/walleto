import admin from "../../../firebase/admin";
import type { WalletoData } from "../types";

type Part = Exclude<keyof WalletoData, "user">;

const QUERIES: Record<Part, { collection: string; where?: [string, unknown] }> = {
  plan: { collection: "recurrentTransactions", where: ["active", true] },
  transactions: { collection: "transactions", where: ["status", "PAID"] },
  categories: { collection: "categories" },
  tags: { collection: "tags" },
  methods: { collection: "paymentMethods" },
  accounts: { collection: "accounts" },
  valuations: { collection: "investmentValuations" },
};

/**
 * The caller's own documents, and only the parts a tool asks for. Every query
 * filters by `userId` plus at most one more equality, so none needs a
 * composite index.
 */
export async function loadData<P extends Part>(
  userId: string,
  parts: readonly P[]
): Promise<Pick<WalletoData, P | "user">> {
  const db = admin.firestore();
  const [userSnap, ...snaps] = await Promise.all([
    db.collection("users").doc(userId).get(),
    ...parts.map((part) => {
      const { collection, where } = QUERIES[part];
      const mine = db.collection(collection).where("userId", "==", userId);
      return (where ? mine.where(where[0], "==", where[1]) : mine).get();
    }),
  ]);

  const data: Record<string, unknown> = { user: userSnap.data() ?? {} };
  parts.forEach((part, i) => {
    data[part] = snaps[i].docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  return data as Pick<WalletoData, P | "user">;
}
