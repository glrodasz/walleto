/** Firestore auto-ids and the materializer's `{itemId}_{date}` ids; never a path. */
export const DOCUMENT_ID = /^[A-Za-z0-9_-]{1,128}$/;

export const isDocumentId = (value: unknown): value is string =>
  typeof value === "string" && DOCUMENT_ID.test(value);
