import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv";

const messy = parseCsv(
  readFileSync(new URL("./fixtures/messy.csv", import.meta.url), "utf8"),
);

describe("messy.csv fixture", () => {
  it("keeps true physical line numbers across mixed endings and skipped blanks", () => {
    expect(messy.map((r) => r.line)).toEqual([
      1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 16,
    ]);
  });

  it("strips the Excel BOM from the first header cell", () => {
    expect(messy[0].cells[0]).toBe("Candidate Name");
  });

  it("keeps a comma inside a quoted job title", () => {
    const lena = messy.find((r) => r.cells[0] === "Lena Lee");
    expect(lena?.cells[2]).toBe("Technician, HVAC");
  });

  it("preserves a multiline note cell and places the next record on its real line", () => {
    const pia = messy.find((r) => r.cells[0] === "Pia Lee");
    expect(pia?.line).toBe(5);
    expect(pia?.cells).toHaveLength(8);
    expect(pia?.cells[7]).toBe(
      'spoke 11/12,\ncallback Monday; said "any time after 3pm, please"',
    );
  });

  it("keeps both rows of an exact duplicate", () => {
    const hanas = messy.filter((r) => r.cells[0] === "Hana Lee");
    expect(hanas).toHaveLength(2);
    expect(hanas[0].cells).toEqual(hanas[1].cells);
  });

  it("preserves blank hiring-manager and status-date cells", () => {
    const eli = messy.find((r) => r.cells[0] === "Eli Kim");
    expect(eli?.cells[3]).toBe("");
    expect(eli?.cells[5]).toBe("");
  });

  it("survives LF- and CR-terminated rows mid-file", () => {
    const rosa = messy.filter(
      (r) => r.cells[0] === "Rosa Lopez" && r.cells[2] === "Plumber",
    );
    expect(rosa.map((r) => r.line)).toEqual([7, 8]);
    expect(rosa.map((r) => r.cells[4])).toEqual([
      "Interview Scheduled",
      "New candidate",
    ]);
  });

  it("the last record ends at EOF without a terminator", () => {
    const last = messy[messy.length - 1];
    expect(last.line).toBe(16);
    expect(last.cells[0]).toBe("Lopez Jr, Kai");
  });

  it("reports no parse issues — the mess here is data mess, not syntax", () => {
    expect(messy.every((r) => r.issues.length === 0)).toBe(true);
  });
});

describe("sample-data.csv (untouched main fixture)", () => {
  const recs = parseCsv(
    readFileSync(new URL("../sample-data.csv", import.meta.url), "utf8"),
  );

  it("yields header + 47 rows on lines 1-48, all 7 cells, no parse issues", () => {
    expect(recs).toHaveLength(48);
    expect(recs.map((r) => r.line)).toEqual(
      Array.from({ length: 48 }, (_, k) => k + 1),
    );
    expect(recs.every((r) => r.cells.length === 7)).toBe(true);
    expect(recs.every((r) => r.issues.length === 0)).toBe(true);
  });

  it("first and last data rows land where expected", () => {
    expect(recs[1].cells[0]).toBe("Kai Lopez");
    expect(recs[47].cells[0]).toBe("Rosa Lopez");
  });
});
