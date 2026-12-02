/** @jest-environment node */
import { buildXlsx, excelSerial } from "./xlsx";

const contents = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("excelSerial", () => {
  it("counts days from Excel's epoch", () => {
    expect(excelSerial("1900-03-01")).toBe(61);
    expect(excelSerial("2026-09-01")).toBe(46266);
  });
});

describe("buildXlsx", () => {
  const book = contents(
    buildXlsx([
      {
        name: "Activity",
        rows: [
          ["Date", "Name", "Amount"],
          [{ date: "2026-09-01" }, "Café & <bread>", 12.5],
          [null, "", 300],
        ],
      },
      { name: "Plan: a/b", rows: [["Name"]] },
    ])
  );

  it("names every sheet, without the characters Excel forbids", () => {
    expect(book).toContain('<sheet name="Activity" sheetId="1" r:id="rId1"/>');
    expect(book).toContain('<sheet name="Plan  a b" sheetId="2" r:id="rId2"/>');
  });

  it("writes text inline and escaped, the header in bold", () => {
    expect(book).toContain('<c r="A1" t="inlineStr" s="1">');
    expect(book).toContain("Café &amp; &lt;bread&gt;");
  });

  it("writes dates as serials and amounts as numbers", () => {
    expect(book).toContain('<c r="A2" s="2"><v>46266</v></c>');
    expect(book).toContain('<c r="C2" s="3"><v>12.5</v></c>');
    expect(book).toContain('<c r="C3" s="3"><v>300</v></c>');
  });

  it("leaves empty cells out, freezes the header and adds a filter", () => {
    expect(book).not.toContain('r="A3"');
    expect(book).toContain('state="frozen"');
    expect(book).toContain('<autoFilter ref="A1:C3"/>');
  });
});
