import { isDocumentId } from "./documentId";

describe("isDocumentId", () => {
  it("accepts Firestore auto-ids and the materializer's dated ids", () => {
    expect(isDocumentId("Zk3pQ9xLm2Vt8Rw1Ny7B")).toBe(true);
    expect(isDocumentId("Zk3pQ9xLm2Vt8Rw1Ny7B_2026-12-01")).toBe(true);
  });

  it.each([
    ["a path into another collection", "abc/users/victim"],
    ["a parent path", "../users"],
    ["a dot segment", ".."],
    ["an encoded slash", "a%2Fb"],
    ["an empty string", ""],
    ["spaces", "a b"],
    ["a null byte", "a\u0000b"],
    ["an array", ["a", "b"]],
    ["an object", { $ne: "" }],
    ["nothing", undefined],
    ["an endless id", "a".repeat(129)],
  ])("refuses %s", (_name, value) => {
    expect(isDocumentId(value)).toBe(false);
  });
});
