import type { Firestore } from "firebase-admin/firestore";
import { atDocumentCap, documentCapError, DOCUMENT_CAPS } from "./documentCaps";

function dbWith(count: number) {
  const where = jest.fn(() => ({
    count: () => ({ get: async () => ({ data: () => ({ count }) }) }),
  }));
  const collection = jest.fn(() => ({ where }));
  return { db: { collection } as unknown as Firestore, collection, where };
}

describe("atDocumentCap", () => {
  it("counts only the caller's documents in that collection", async () => {
    const { db, collection, where } = dbWith(3);
    expect(await atDocumentCap(db, "tags", "ana")).toBe(false);
    expect(collection).toHaveBeenCalledWith("tags");
    expect(where).toHaveBeenCalledWith("userId", "==", "ana");
  });

  it("says stop at the cap, not one past it", async () => {
    expect(await atDocumentCap(dbWith(DOCUMENT_CAPS.accounts - 1).db, "accounts", "ana")).toBe(
      false
    );
    expect(await atDocumentCap(dbWith(DOCUMENT_CAPS.accounts).db, "accounts", "ana")).toBe(true);
  });

  it("names the limit in the error", () => {
    expect(documentCapError("transactions")).toBe(
      "You've reached the limit of 10,000 for this list"
    );
  });
});
