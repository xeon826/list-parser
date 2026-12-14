import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv";
import { normalizeCsv } from "../src/normalize";
import { buildStuckReport } from "../src/stuck";

const TODAY = { year: 2026, month: 12, day: 7 };

const sampleRows = normalizeCsv(
  parseCsv(
    readFileSync(new URL("../sample-data.csv", import.meta.url), "utf8"),
  ),
).rows;

const baseline = buildStuckReport(sampleRows, TODAY, null);
const atDefaultThreshold = buildStuckReport(sampleRows, TODAY, 7); // 7 is the shipped UI default
const gentle = buildStuckReport(sampleRows, TODAY, 30);

describe("sample-data.csv stuck report (threshold off)", () => {
  it("16 stuck rows: 9 assessment, 4 interview-requested, 5 missing dates (two rows double-fire)", () => {
    expect(baseline.stuckCount).toBe(16);
    expect(baseline.allRows).toHaveLength(47);
  });

  it("groups per manager alphabetically, blank-manager section last", () => {
    expect(baseline.sections.map((s) => s.hiringManager)).toEqual([
      "Dana Wu",
      "Mike Torres",
      "",
    ]);
    expect(baseline.sections[0].rows.map((r) => r.line)).toEqual([
      14, 15, 20, 34, 42, 46,
    ]);
    expect(baseline.sections[1].rows.map((r) => r.line)).toEqual([3, 4, 7, 13, 26, 27]);
    expect(baseline.sections[2].rows.map((r) => r.line)).toEqual([10, 18, 35, 45]);
  });

  it("every row carries daysStuck — number or unknown, never undefined", () => {
    for (const row of baseline.allRows) {
      expect(row.daysStuck === null || typeof row.daysStuck === "number").toBe(true);
    }
    const rosa = baseline.allRows.find((r) => r.line === 7)!;
    expect(rosa.daysStuck).toBe(25);
    const kaiBrown = baseline.allRows.find((r) => r.line === 13)!;
    expect(kaiBrown.daysStuck).toBe(26);
    const lena = baseline.allRows.find((r) => r.line === 26)!;
    expect(lena.daysStuck).toBe(22);
    const eli = baseline.allRows.find((r) => r.line === 45)!;
    expect(eli.daysStuck).toBeNull();
  });

  it("rule 3 hits Offer Sent with a blank date — done-note's explicit case", () => {
    const eli = baseline.allRows.find((r) => r.line === 45)!;
    expect(eli.status).toBe("Offer Sent");
    expect(eli.reasons).toEqual(["status date is missing or unreadable"]);
    expect(eli.stuck).toBe(true);
  });

  it("rule stacking on line 3: interview requested + unreadable date", () => {
    const lena = baseline.allRows.find((r) => r.line === 3)!;
    expect(lena.reasons).toEqual([
      "invited to interview but it never got booked",
      "status date is missing or unreadable",
    ]);
  });

  it("duplicates: exactly the three same-email-same-job groups", () => {
    expect(baseline.duplicates).toEqual([
      { email: "hana.lee@example.com", jobTitle: "HVAC Technician", lines: [5, 47] },
      { email: "rosa.lopez@example.com", jobTitle: "Plumber", lines: [6, 48] },
      { email: "tara.reyes@example.com", jobTitle: "HVAC Technician", lines: [24, 25] },
    ]);
    expect(baseline.allRows.find((r) => r.line === 5)!.duplicateLines).toEqual([47]);
    expect(baseline.allRows.find((r) => r.line === 47)!.duplicateLines).toEqual([5]);
    expect(baseline.allRows.find((r) => r.line === 24)!.duplicateLines).toEqual([25]);
    expect(baseline.allRows.find((r) => r.line === 6)!.duplicateLines).toEqual([48]);
  });

  it("the conflicting duplicate pairs are not stuck (threshold off) — reported only", () => {
    const stuckLines = baseline.allRows.filter((r) => r.stuck).map((r) => r.line);
    for (const line of [5, 6, 24, 25, 47, 48]) {
      expect(stuckLines).not.toContain(line);
    }
    expect(baseline.sections[1].email).not.toContain("Note: same email and job");
  });

  it("section drafts name their manager and the right count", () => {
    expect(baseline.sections[1].email).toContain("To: Mike Torres");
    expect(baseline.sections[1].email).toContain("6 candidates are stuck:");
    expect(baseline.sections[0].email).toContain("6 candidates are stuck:");
    expect(baseline.sections[2].email).toContain("To: (no hiring manager on file)");
    expect(baseline.sections[2].email).toContain("4 candidates are stuck:");
  });
});

describe("threshold behavior on the real sample", () => {
  it("threshold 30 changes nothing — the oldest row is 27 days", () => {
    expect(gentle.stuckCount).toBe(16);
  });

  it("threshold 7 sticks 36 of 47 — exactly-7-day rows and every Rejected/Offer Sent row sit out", () => {
    expect(atDefaultThreshold.stuckCount).toBe(36);
    for (const line of [24, 28]) {
      const row = atDefaultThreshold.allRows.find((r) => r.line === line)!;
      expect(row.stuck).toBe(false);
      expect(row.daysStuck).toBe(7);
    }
    for (const line of [8, 11, 25, 29, 31, 33, 36, 37, 38]) {
      const row = atDefaultThreshold.allRows.find((r) => r.line === line)!;
      expect(row.stuck).toBe(false);
    }
  });

  it("the aging reason carries the row's real day count", () => {
    const kai = atDefaultThreshold.allRows.find((r) => r.line === 2)!;
    expect(kai.reasons).toContain("in this status for 27 days — over the 7-day limit");
  });
});

describe("the shipped default threshold (7) — Fletcher's gap", () => {
  it("puts Kai Lopez and Sam Santos in Dana Wu's section with zero interaction", () => {
    const dana = atDefaultThreshold.sections[0];
    expect(dana.hiringManager).toBe("Dana Wu");
    const names = dana.rows.map((r) => r.candidateName);
    expect(names).toContain("Kai Lopez");
    expect(names).toContain("Sam Santos");
    expect(names[0]).toBe("Kai Lopez"); // line 2 sorts first in line order
  });

  it("both are caught by the aging rule with their real day counts", () => {
    const kai = atDefaultThreshold.allRows.find((r) => r.candidateName === "Kai Lopez" && r.line === 2)!;
    const sam = atDefaultThreshold.allRows.find((r) => r.candidateName === "Sam Santos")!;
    expect(kai.status).toBe("Interview Scheduled");
    expect(kai.daysStuck).toBe(27);
    expect(kai.reasons).toContain("in this status for 27 days — over the 7-day limit");
    expect(sam.status).toBe("Interview Scheduled");
    expect(sam.daysStuck).toBe(23);
    expect(sam.reasons).toContain("in this status for 23 days — over the 7-day limit");
  });
});
