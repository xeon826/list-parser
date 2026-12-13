import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv";
import {
  isKnownStatus,
  isPlaceholderValue,
  normalizeCsv,
  normalizeStatus,
  parseScore,
  parseStatusDate,
  STATUS_VOCABULARY,
} from "../src/normalize";

const HEADER =
  "Candidate Name,Email,Job Title,Hiring Manager,Status,Status Date,Assessment Score";

const DATA = "Kai,a@b.com,Job,Mgr,Rejected,2026-11-01,72";

function normalizeOne(csv: string) {
  const { rows, report } = normalizeCsv(parseCsv(csv));
  return { row: rows[0], rows, report };
}

describe("normalizeCsv headers", () => {
  it("maps columns by name regardless of order, case, and spacing", () => {
    const csv =
      " status date , EMAIL,Assessment  Score,job title,CANDIDATE NAME,hiring manager,STATUS\n" +
      "2026-11-10,a@b.com,91,HVAC Tech,Kai Lopez,Dana Wu,interview scheduled";
    const { row, report } = normalizeOne(csv);
    expect(report).toEqual({ unknownColumns: [], duplicateColumns: [] });
    expect(row).toMatchObject({
      candidateName: "Kai Lopez",
      email: "a@b.com",
      jobTitle: "HVAC Tech",
      hiringManager: "Dana Wu",
      status: "Interview Scheduled",
      assessmentScore: 91,
    });
    expect(row.statusDate).toEqual({ year: 2026, month: 11, day: 10 });
  });

  it("matches headers with all internal spacing removed", () => {
    const { row } = normalizeOne(
      "CandidateName,Email,JobTitle,HiringManager,Status,StatusDate,AssessmentScore\n" + DATA,
    );
    expect(row.hiringManager).toBe("Mgr");
    expect(row.statusDate).toEqual({ year: 2026, month: 11, day: 1 });
  });

  it("reports unknown columns instead of crashing", () => {
    const { row, report } = normalizeOne(csv(HEADER + ",Notes"));
    expect(report.unknownColumns).toEqual(["Notes"]);
    expect(row.candidateName).toBe("Kai");
    expect(row.assessmentScore).toBe(72);
  });

  it("treats a missing column as blank fields, not an error", () => {
    const { row, report } = normalizeOne(
      "Candidate Name,Email,Job Title,Status,Status Date\nKai,a@b.com,Job,Rejected,2026-11-01",
    );
    expect(row.hiringManager).toBe("");
    expect(row.assessmentScore).toBeNull();
    expect(row.status).toBe("Rejected");
    expect(report.unknownColumns).toEqual([]);
    expect(row.issues).toEqual([]);
  });

  it("uses the first occurrence of a duplicated column and reports it", () => {
    const { row, report } = normalizeOne(csv(HEADER + ",Status"));
    expect(report.duplicateColumns).toEqual(["Status"]);
    expect(row.status).toBe("Rejected");
  });

  it("reports an unnamed trailing column", () => {
    const { report } = normalizeOne(csv(HEADER + ","));
    expect(report.unknownColumns).toEqual([""]);
  });

  it("handles an empty file", () => {
    expect(normalizeCsv(parseCsv(""))).toEqual({
      rows: [],
      report: { unknownColumns: [], duplicateColumns: [] },
    });
  });

  it("handles a header-only file", () => {
    const { rows, report } = normalizeCsv(parseCsv(HEADER));
    expect(rows).toEqual([]);
    expect(report.unknownColumns).toEqual([]);
  });
});

describe("normalizeCsv statuses", () => {
  it("matches all seven statuses case-insensitively and canonicalizes", () => {
    const variants: Array<[string, string]> = [
      ["interview scheduled", "Interview Scheduled"],
      ["INTERVIEW REQUESTED", "Interview Requested"],
      ["send assessment", "Send Assessment"],
      ["assessment completed", "Assessment Completed"],
      ["offer sent", "Offer Sent"],
      ["rejected", "Rejected"],
      ["NEW CANDIDATE", "New candidate"],
      ["  new candidate  ", "New candidate"],
    ];
    for (const [raw, want] of variants) {
      expect(normalizeStatus(raw)).toEqual({ status: want, issue: null });
    }
  });

  it("every vocabulary entry round-trips to itself", () => {
    for (const s of STATUS_VOCABULARY) {
      expect(normalizeStatus(s).status).toBe(s);
    }
  });

  it("blank status becomes null without a flag", () => {
    expect(normalizeStatus("")).toEqual({ status: null, issue: null });
    expect(normalizeStatus("   ")).toEqual({ status: null, issue: null });
  });

  it("unknown status stays as written and is flagged — no closest-match guessing", () => {
    expect(normalizeStatus("Rejected!!")).toEqual({
      status: "Rejected!!",
      issue: 'unknown status: "Rejected!!"',
    });
    expect(normalizeStatus("Interview Schduled").status).toBe("Interview Schduled");
    expect(normalizeStatus("Interview Schduled").issue).toContain("unknown status");
  });

  it("isKnownStatus discriminates canonical values", () => {
    expect(isKnownStatus("Rejected")).toBe(true);
    expect(isKnownStatus("Rejected!!")).toBe(false);
    expect(isKnownStatus(null)).toBe(false);
  });
});

describe("parseStatusDate", () => {
  it("parses ISO dates", () => {
    expect(parseStatusDate("2026-11-10")).toEqual({
      date: { year: 2026, month: 11, day: 10 },
      issue: null,
    });
  });

  it("parses D Mon YYYY case-insensitively", () => {
    expect(parseStatusDate("12 Nov 2026").date).toEqual({ year: 2026, month: 11, day: 12 });
    expect(parseStatusDate("30 nov 2026").date).toEqual({ year: 2026, month: 11, day: 30 });
  });

  it("reads numeric dates month-first (US)", () => {
    expect(parseStatusDate("11/30/2026")).toEqual({
      date: { year: 2026, month: 11, day: 30 },
      issue: null,
    });
  });

  it("goes day-first only when the first number cannot be a month", () => {
    expect(parseStatusDate("25/11/2026")).toEqual({
      date: { year: 2026, month: 11, day: 25 },
      issue: null,
    });
  });

  it("flags numeric dates where both readings are valid and disagree — US reading wins", () => {
    const r = parseStatusDate("11/12/2026");
    expect(r.date).toEqual({ year: 2026, month: 11, day: 12 });
    expect(r.issue).toBe('ambiguous numeric date: "11/12/2026" (2026-11-12 or 2026-12-11)');
  });

  it("does not flag numeric dates where both readings agree", () => {
    expect(parseStatusDate("11/11/2026")).toEqual({
      date: { year: 2026, month: 11, day: 11 },
      issue: null,
    });
  });

  it("blank dates become null and are reported", () => {
    expect(parseStatusDate("")).toEqual({ date: null, issue: "blank status date" });
    expect(parseStatusDate("   ")).toEqual({ date: null, issue: "blank status date" });
  });

  it("unparseable dates become null and are reported", () => {
    for (const bad of [
      "2026-13-01",
      "30 Feb 2026",
      "32 Nov 2026",
      "13/13/2026",
      "yesterday",
      "11/12/26",
    ]) {
      const r = parseStatusDate(bad);
      expect(r.date).toBeNull();
      expect(r.issue).toContain("unreadable status date");
    }
  });

  it("validates the calendar, including leap years", () => {
    expect(parseStatusDate("29 Feb 2024").date).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseStatusDate("2024-02-29").date).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseStatusDate("29 Feb 2026").date).toBeNull();
    expect(parseStatusDate("2026-02-29").issue).toContain("unreadable status date");
  });

  it("accepts leading and trailing whitespace on dates", () => {
    expect(parseStatusDate("  2026-11-10  ").date).toEqual({ year: 2026, month: 11, day: 10 });
  });

  it("rejects full month names — only the audited three formats", () => {
    expect(parseStatusDate("12 November 2026").date).toBeNull();
  });

  it("parses Excel's month-first 'Nov 12, 2026' form", () => {
    expect(parseStatusDate("Nov 12, 2026")).toEqual({
      date: { year: 2026, month: 11, day: 12 },
      issue: null,
    });
    expect(parseStatusDate("nov 12, 2026").date).toEqual({
      year: 2026,
      month: 11,
      day: 12,
    });
  });

  it("month-first works without the comma too — an unparseable date is a false stuck flag", () => {
    expect(parseStatusDate("Nov 12 2026")).toEqual({
      date: { year: 2026, month: 11, day: 12 },
      issue: null,
    });
  });

  it("month-first still needs day and year separated — no run-together dates", () => {
    expect(parseStatusDate("Nov 122026").date).toBeNull();
  });

  it("month-first form validates the calendar and rejects garbage months", () => {
    expect(parseStatusDate("Feb 29, 2024").date).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseStatusDate("Feb 30, 2026").date).toBeNull();
    expect(parseStatusDate("Nev 12, 2026").date).toBeNull();
  });
});

describe("isPlaceholderValue", () => {
  it("matches the junk strings after trimming, case-insensitively", () => {
    for (const junk of ["N/A", "NA", "null", "TBD", "-", "unknown"]) {
      expect(isPlaceholderValue(junk)).toBe(true);
      expect(isPlaceholderValue(`  ${junk.toLowerCase()}  `)).toBe(true);
    }
  });

  it("never matches substrings or real values", () => {
    for (const real of ["", "n/a@x.com", "N/A2", "unknown2", "Mina", "TBD-ish", "under"]) {
      expect(isPlaceholderValue(real)).toBe(false);
    }
  });
});

describe("parseScore", () => {
  it("parses numeric scores", () => {
    expect(parseScore("64")).toEqual({ score: 64, issue: null });
    expect(parseScore("64.5")).toEqual({ score: 64.5, issue: null });
  });

  it("blank scores become null without a flag", () => {
    expect(parseScore("")).toEqual({ score: null, issue: null });
    expect(parseScore("  ")).toEqual({ score: null, issue: null });
  });

  it("unreadable scores become null and are flagged", () => {
    expect(parseScore("abc")).toEqual({
      score: null,
      issue: 'unreadable assessment score: "abc"',
    });
  });
});

describe("normalizeCsv row behaviors", () => {
  it("carries parser issues through to the normalized row", () => {
    const { rows } = normalizeCsv(
      parseCsv(HEADER + '\nKai,a@b.com,Job,Mgr,"unclosed,2026-11-01,72'),
    );
    expect(rows[0].issues).toContain("unclosed quote");
  });

  it("flags rows longer than the header without disturbing the mapping", () => {
    const { rows } = normalizeOne(
      HEADER + "\nKai,a@b.com,Job,Mgr,Rejected,2026-11-01,72,extra,more",
    );
    expect(rows[0].issues).toContain("row has more cells than the header (9 > 7)");
    expect(rows[0].candidateName).toBe("Kai");
    expect(rows[0].assessmentScore).toBe(72);
  });

  it("treats short rows as blank trailing fields — the absent date still reports its blankness", () => {
    const { rows } = normalizeCsv(parseCsv(HEADER + "\nKai,a@b.com"));
    expect(rows[0].candidateName).toBe("Kai");
    expect(rows[0].hiringManager).toBe("");
    expect(rows[0].assessmentScore).toBeNull();
    expect(rows[0].status).toBeNull();
    expect(rows[0].issues).toEqual(["blank status date"]);
  });

  it("leaves text cells exactly as written", () => {
    const { rows } = normalizeOne(csv(HEADER));
    expect(rows[0].candidateName).toBe("Kai");
    const padded = normalizeCsv(
      parseCsv(HEADER + "\n  Kai Lopez  ,a@b.com,Job,Mgr,Rejected,2026-11-01,72"),
    );
    expect(padded.rows[0].candidateName).toBe("  Kai Lopez  ");
  });
});

/** Helper: header + one data row, so tests read as tables. */
function csv(header: string): string {
  return header + "\n" + DATA;
}
