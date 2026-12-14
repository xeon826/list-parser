import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv";
import { normalizeCsv } from "../src/normalize";
import { buildStuckReport } from "../src/stuck";
import { collectQualityEntries, parseThresholdInput } from "../src/ui-data";

const TODAY = { year: 2026, month: 12, day: 7 };
const HEADER =
  "Candidate Name,Email,Job Title,Hiring Manager,Status,Status Date,Assessment Score";

describe("parseThresholdInput", () => {
  it("blank means off", () => {
    expect(parseThresholdInput("")).toBeNull();
    expect(parseThresholdInput("   ")).toBeNull();
  });

  it("anything invalid means off", () => {
    for (const bad of ["abc", "7d", "Infinity", "NaN", "1,5"]) {
      expect(parseThresholdInput(bad)).toBeNull();
    }
  });

  it("anything under 1 means off", () => {
    for (const bad of ["0", "-3", "0.9"]) {
      expect(parseThresholdInput(bad)).toBeNull();
    }
  });

  it("valid values floor to whole days", () => {
    expect(parseThresholdInput("7")).toBe(7);
    expect(parseThresholdInput(" 7 ")).toBe(7);
    expect(parseThresholdInput("007")).toBe(7);
    expect(parseThresholdInput("7.9")).toBe(7);
    expect(parseThresholdInput("1")).toBe(1);
  });
});

describe("shipped threshold default", () => {
  it("the threshold box defaults to 7 so the aging rule is on out of the box", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const input = /<input[^>]*id="threshold"[^>]*>/.exec(html)![0];
    expect(input).toContain('value="7"');
  });
});

describe("collectQualityEntries", () => {
  it("collects file-level flags, duplicates, then row flags in line order", () => {
    const normalized = normalizeCsv(
      parseCsv(
        "Candidate Name,Email,Job Title,Status,Status Date,Extra\n" +
          "A,a@x.com,Job,Interview Requested,,\n" +
          "B,b@x.com,Job,Offer Sent,2026-11-01,\n" +
          "A,a@x.com,Job,Interview Requested,,\n",
      ),
    );
    const stuck = buildStuckReport(normalized.rows, TODAY, null);
    const entries = collectQualityEntries(
      normalized.report,
      normalized.rows,
      stuck.duplicates,
    );
    expect(entries.map((e) => e.text)).toEqual([
      "hiring manager: blank or placeholder on 3 rows",
      'unknown column: "Extra"',
      "duplicate: a@x.com + Job on lines 2, 4",
      "line 2: blank status date",
      "line 4: blank status date",
    ]);
    expect(entries[0].kind).toBe("column");
    expect(entries[0].line).toBeNull();
    expect(entries[1].kind).toBe("column");
    expect(entries[2].kind).toBe("duplicate");
    expect(entries[3].kind).toBe("row");
    expect(entries[3].line).toBe(2);
    expect(entries[4].kind).toBe("row");
    expect(entries[4].line).toBe(4);
  });

  it("duplicate columns get their own entry", () => {
    const normalized = normalizeCsv(
      parseCsv(HEADER + ",Status\nA,a@x.com,Job,M,Rejected,2026-11-01,72,Offer Sent"),
    );
    const stuck = buildStuckReport(normalized.rows, TODAY, null);
    const entries = collectQualityEntries(
      normalized.report,
      normalized.rows,
      stuck.duplicates,
    );
    expect(entries).toEqual([
      { kind: "column", line: null, text: 'duplicate column: "Status" — first occurrence wins' },
    ]);
  });

  it("parser issues ride along on the row entry", () => {
    const normalized = normalizeCsv(
      parseCsv(HEADER + '\nA,a@x.com,Job,M,"unclosed,2026-11-01,72'),
    );
    const stuck = buildStuckReport(normalized.rows, TODAY, null);
    const entries = collectQualityEntries(
      normalized.report,
      normalized.rows,
      stuck.duplicates,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].text).toContain("unclosed quote");
  });

  it("summarizes blank and placeholder values per column, only when non-zero", () => {
    const normalized = normalizeCsv(
      parseCsv(
        HEADER +
          "\n,N/A,Job,M,Assessment Completed,2026-11-01,70" +
          "\nN/A,real@x.com,Job,M,Offer Sent,2026-11-02,71" +
          "\nReal,other@x.com,tbd,Unknown,,2026-11-03,72",
      ),
    );
    const stuck = buildStuckReport(normalized.rows, TODAY, null);
    const entries = collectQualityEntries(
      normalized.report,
      normalized.rows,
      stuck.duplicates,
    );
    expect(entries.map((e) => e.text)).toEqual([
      "candidate name: blank or placeholder on 2 rows",
      "email: blank or placeholder on 1 row",
      "job title: blank or placeholder on 1 row",
      "hiring manager: blank or placeholder on 1 row",
      "status: blank or placeholder on 1 row",
    ]);
    for (const entry of entries) {
      expect(entry.kind).toBe("column");
      expect(entry.line).toBeNull();
    }
  });

  it("clean input yields no entries", () => {
    const normalized = normalizeCsv(
      parseCsv(HEADER + "\nA,a@x.com,Job,M,Offer Sent,2026-11-01,70"),
    );
    const stuck = buildStuckReport(normalized.rows, TODAY, null);
    expect(
      collectQualityEntries(normalized.report, normalized.rows, stuck.duplicates),
    ).toEqual([]);
  });
});
