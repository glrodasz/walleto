import { toCsv } from "./csv";

describe("toCsv", () => {
  it("starts with a BOM and ends rows with CRLF", () => {
    expect(toCsv([["a", 1]])).toBe("﻿a,1\r\n");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(toCsv([['Rent, "flat"', "two\nlines"]])).toBe('﻿"Rent, ""flat""","two\nlines"\r\n');
  });

  it("writes empty cells for null, undefined and non-finite numbers", () => {
    expect(toCsv([[null, undefined, NaN, 0]])).toBe("﻿,,,0\r\n");
  });

  it("keeps text that looks like a formula from running", () => {
    expect(toCsv([["=SUM(A1)", "+1", "@x", "-2"]])).toBe("﻿'=SUM(A1),'+1,'@x,'-2\r\n");
  });

  it("leaves negative numbers alone", () => {
    expect(toCsv([[-2.5]])).toBe("﻿-2.5\r\n");
  });
});
