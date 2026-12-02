/** @jest-environment node */
import { crc32, zip } from "./zip";

const enc = new TextEncoder();
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("crc32", () => {
  it("matches the standard check value", () => {
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
  });
});

describe("zip", () => {
  it("stores each entry uncompressed behind a local header", () => {
    const out = zip([
      { name: "a.txt", data: enc.encode("hello") },
      { name: "dir/b.txt", data: enc.encode("world") },
    ]);
    const view = new DataView(out.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(text(out)).toContain("a.txthello");
    expect(text(out)).toContain("dir/b.txtworld");
  });

  it("ends with a directory record that counts the entries", () => {
    const out = zip([
      { name: "a", data: enc.encode("1") },
      { name: "b", data: enc.encode("2") },
    ]);
    const end = new DataView(out.buffer, out.length - 22);
    expect(end.getUint32(0, true)).toBe(0x06054b50);
    expect(end.getUint16(10, true)).toBe(2);
  });
});
