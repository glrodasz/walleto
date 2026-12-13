import type { Firestore } from "firebase-admin/firestore";

/**
 * The most documents one user may hold in each collection, archived and
 * skipped ones included. Generous for a household's finances for decades,
 * and what stops a single account from filling the shared database.
 */
export const DOCUMENT_CAPS = {
  transactions: 10_000,
  investmentValuations: 5_000,
  recurrentTransactions: 1_000,
  categories: 500,
  tags: 500,
  accounts: 200,
  paymentMethods: 200,
} as const;

export type CappedCollection = keyof typeof DOCUMENT_CAPS;

/** True when the user can't add another document to the collection. */
export async function atDocumentCap(
  db: Firestore,
  collection: CappedCollection,
  userId: string
): Promise<boolean> {
  const snap = await db.collection(collection).where("userId", "==", userId).count().get();
  return snap.data().count >= DOCUMENT_CAPS[collection];
}

export const documentCapError = (collection: CappedCollection) =>
  `You've reached the limit of ${DOCUMENT_CAPS[collection].toLocaleString("en-US")} for this list`;
