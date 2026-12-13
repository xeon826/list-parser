import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv";

describe("parseCsv basics", () => {
  it("parses a simple unquoted row", () => {
    expect(parseCsv("a,b,c")).toEqual([
      { line: 1, cells: ["a", "b", "c"], issues: [] },
    ]);
  });

  it("numbers records by physical line", () => {
    const recs = parseCsv("h1,h2\nr1,r2\nr3,r4");
    expect(recs.map((r) => r.line)).toEqual([1, 2, 3]);
    expect(recs[2].cells).toEqual(["r3", "r4"]);
  });

  it("keeps empty middle fields", () => {
    expect(parseCsv("a,,c")[0].cells).toEqual(["a", "", "c"]);
  });

  it("keeps an empty trailing field (blank score column)", () => {
    expect(parseCsv("Kai,kai@x.com,2026-11-10,")[0].cells).toEqual([
      "Kai",
      "kai@x.com",
      "2026-11-10",
      "",
    ]);
  });
});

describe("parseCsv quoted fields", () => {
  it("strips wrapping quotes", () => {
    expect(parseCsv('"plain",x')[0].cells).toEqual(["plain", "x"]);
  });

  it("keeps commas inside quoted fields", () => {
    expect(parseCsv('"Technician, HVAC",Mike Torres')[0].cells).toEqual([
      "Technician, HVAC",
      "Mike Torres",
    ]);
  });

  it("keeps newlines inside quoted fields and counts the physical line", () => {
    const recs = parseCsv('"spoke 11/12,\ncallback Monday",91\nnext,row');
    expect(recs[0].cells[0]).toBe("spoke 11/12,\ncallback Monday");
    expect(recs[0].line).toBe(1);
    expect(recs[1].line).toBe(3);
  });

  it("keeps CRLF inside quoted fields exactly as-is (no silent normalization)", () => {
    const recs = parseCsv('"a\r\nb"\nx');
    expect(recs[0].cells[0]).toBe("a\r\nb");
    expect(recs[1].line).toBe(3);
  });

  it("unescapes doubled quotes inside quoted fields", () => {
    expect(parseCsv('"said ""any time""",x')[0].cells).toEqual([
      'said "any time"',
      "x",
    ]);
  });

  it("parses a quoted field holding a single literal quote", () => {
    expect(parseCsv('""""')[0].cells).toEqual(['"']);
  });

  it("treats three quotes as open + escaped quote + missing close", () => {
    const recs = parseCsv('"""');
    expect(recs[0].cells).toEqual(['"']);
    expect(recs[0].issues).toContain("unclosed quote");
  });
});

describe("parseCsv line endings", () => {
  it("splits records on lone CR", () => {
    expect(parseCsv("a\rb").map((r) => r.line)).toEqual([1, 2]);
  });

  it("splits records on CRLF", () => {
    expect(parseCsv("a\r\nb").map((r) => r.line)).toEqual([1, 2]);
  });

  it("handles LF, CRLF and CR mixed in one file", () => {
    const recs = parseCsv("a\nb\r\nc\rd");
    expect(recs.map((r) => [r.line, r.cells[0]])).toEqual([
      [1, "a"],
      [2, "b"],
      [3, "c"],
      [4, "d"],
    ]);
  });
});

describe("parseCsv blank lines", () => {
  it("skips genuinely blank lines between records", () => {
    expect(parseCsv("a\n\n\nb").map((r) => r.line)).toEqual([1, 4]);
  });

  it("skips trailing blank lines without a phantom record", () => {
    expect(parseCsv("a\n\n")).toHaveLength(1);
    expect(parseCsv("a\r\n\r\n")).toHaveLength(1);
  });

  it("skips blank CRLF lines and keeps the true line numbers", () => {
    expect(parseCsv("a\r\n\r\nb").map((r) => r.line)).toEqual([1, 3]);
  });

  it("keeps a whitespace-only line as a record — blank means zero characters", () => {
    const recs = parseCsv("a\n \nb");
    expect(recs.map((r) => r.line)).toEqual([1, 2, 3]);
    expect(recs[1].cells).toEqual([" "]);
  });

  it("returns no records for empty input", () => {
    expect(parseCsv("")).toEqual([]);
  });

  it("returns no records for input that is only line breaks", () => {
    expect(parseCsv("\n\r\n\r")).toEqual([]);
  });
});

describe("parseCsv BOM", () => {
  it("strips a leading UTF-8 BOM", () => {
    const recs = parseCsv("\uFEFFa,b");
    expect(recs[0].cells).toEqual(["a", "b"]);
    expect(recs[0].line).toBe(1);
  });

  it("leaves a BOM in the middle of the file alone", () => {
    expect(parseCsv("a,\uFEFFb")[0].cells).toEqual(["a", "\uFEFFb"]);
  });

  it("treats a lone BOM as an empty file", () => {
    expect(parseCsv("\uFEFF")).toEqual([]);
  });
});

describe("parseCsv hostile input (lenient, never silent)", () => {
  it("flags an unclosed quote at end of input", () => {
    const recs = parseCsv('a,"unclosed');
    expect(recs[0].cells).toEqual(["a", "unclosed"]);
    expect(recs[0].issues).toContain("unclosed quote");
  });

  it("an unclosed quote swallows the rest of the file — loudly", () => {
    const recs = parseCsv('a,"oops\nb,c\nd,e');
    expect(recs).toHaveLength(1);
    expect(recs[0].cells[1]).toBe("oops\nb,c\nd,e");
    expect(recs[0].issues).toContain("unclosed quote");
  });

  it("keeps text after a closing quote as data and flags it", () => {
    const recs = parseCsv('"a"junk,b');
    expect(recs[0].cells).toEqual(["ajunk", "b"]);
    expect(recs[0].issues).toContain("text after closing quote");
  });
});

describe("parseCsv records spanning lines", () => {
  it("reports the start line, not the end line", () => {
    const recs = parseCsv('"x\ny",1\nz');
    expect(recs[0].line).toBe(1);
    expect(recs[1].line).toBe(3);
  });
});

describe("parseCsv large input", () => {
  it("chews through 10,000 rows", () => {
    const rows: string[] = [];
    for (let k = 0; k < 10000; k++) {
      rows.push(`name ${k},a@b.com,Job,Mgr,New candidate,2026-11-01,${k % 100}`);
    }
    const recs = parseCsv(rows.join("\r\n") + "\r\n");
    expect(recs).toHaveLength(10000);
    expect(recs[9999].line).toBe(10000);
    expect(recs.every((r) => r.issues.length === 0)).toBe(true);
  });
});
