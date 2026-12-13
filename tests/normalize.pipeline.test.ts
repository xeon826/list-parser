import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv";
import {
  normalizeCsv,
  STATUS_VOCABULARY,
} from "../src/normalize";

const messy = normalizeCsv(
  parseCsv(
    readFileSync(new URL("./fixtures/messy.csv", import.meta.url), "utf8"),
  ),
);

describe("messy.csv through the pipeline", () => {
  it("all seven known columns, nothing unknown", () => {
    expect(messy.report).toEqual({ unknownColumns: [], duplicateColumns: [] });
    expect(messy.rows).toHaveLength(13); // 14 records = header + 13 data rows
  });

  it("the ragged 8-cell note row is flagged and keeps its parsed fields", () => {
    const pia = messy.rows.find((r) => r.line === 5);
    expect(pia).toBeDefined();
    expect(pia!.issues).toContain("row has more cells than the header (8 > 7)");
    expect(pia!.status).toBe("Interview Requested");
    expect(pia!.statusDate).toBeNull();
    expect(pia!.issues).toContain("blank status date");
    expect(pia!.assessmentScore).toBe(91);
  });

  it("duplicate rows both normalize to the same canonical values", () => {
    const hanas = messy.rows.filter((r) => r.candidateName === "Hana Lee");
    expect(hanas).toHaveLength(2);
    for (const h of hanas) {
      expect(h.status).toBe("Send Assessment");
      expect(h.statusDate).toEqual({ year: 2026, month: 11, day: 12 });
    }
  });

  it("the quoted-comma name survives normalization untouched", () => {
    const last = messy.rows[messy.rows.length - 1];
    expect(last.candidateName).toBe("Lopez Jr, Kai");
    expect(last.status).toBe("Assessment Completed");
    expect(last.statusDate).toEqual({ year: 2026, month: 11, day: 20 });
    expect(last.assessmentScore).toBe(77);
  });

  it("blank manager cells are empty strings, dates and scores typed", () => {
    const eli = messy.rows.find((r) => r.candidateName === "Eli Kim");
    expect(eli!.hiringManager).toBe("");
    expect(eli!.statusDate).toBeNull();
    expect(eli!.assessmentScore).toBe(91);
    expect(eli!.issues).toContain("blank status date");
  });
});

const sample = normalizeCsv(
  parseCsv(
    readFileSync(new URL("../sample-data.csv", import.meta.url), "utf8"),
  ),
);

describe("sample-data.csv through the pipeline", () => {
  it("47 data rows, no unknown or duplicate columns", () => {
    expect(sample.rows).toHaveLength(47);
    expect(sample.report).toEqual({ unknownColumns: [], duplicateColumns: [] });
  });

  it("every status is canonical vocabulary — nothing flagged as unknown", () => {
    for (const row of sample.rows) {
      expect(
        row.status === null || (STATUS_VOCABULARY as readonly string[]).includes(row.status),
      ).toBe(true);
    }
    expect(sample.rows.some((r) => r.issues.some((i) => i.startsWith("unknown status")))).toBe(
      false,
    );
    const seen = new Set(sample.rows.map((r) => r.status));
    for (const s of STATUS_VOCABULARY) {
      expect(seen.has(s)).toBe(true);
    }
  });

  it("exactly one ambiguous numeric date: line 9, 11/12/2026, kept as Nov 12", () => {
    const flagged = sample.rows.filter((r) =>
      r.issues.some((i) => i.startsWith("ambiguous numeric date")),
    );
    expect(flagged).toHaveLength(1);
    expect(flagged[0].line).toBe(9);
    expect(flagged[0].email).toBe("nia.brown@example.com");
    expect(flagged[0].statusDate).toEqual({ year: 2026, month: 11, day: 12 });
  });

  it("the five blank status dates are exactly lines 3, 4, 20, 45, 46", () => {
    const blank = sample.rows.filter((r) =>
      r.issues.some((i) => i === "blank status date"),
    );
    expect(blank.map((r) => r.line)).toEqual([3, 4, 20, 45, 46]);
    for (const r of blank) {
      expect(r.statusDate).toBeNull();
    }
  });

  it("both date formats in the wild parse to the same shape", () => {
    const rosa = sample.rows.find((r) => r.line === 6);
    expect(rosa!.statusDate).toEqual({ year: 2026, month: 11, day: 17 }); // ISO
    const hana = sample.rows.find((r) => r.line === 5);
    expect(hana!.statusDate).toEqual({ year: 2026, month: 11, day: 12 }); // 12 Nov 2026
    const tara = sample.rows.find((r) => r.line === 24);
    expect(tara!.statusDate).toEqual({ year: 2026, month: 11, day: 30 }); // 30 Nov 2026
  });

  it("scores: 36 numeric, 11 null, and the nulls are exactly the blank-score lines", () => {
    const numeric = sample.rows.filter((r) => r.assessmentScore !== null);
    expect(numeric).toHaveLength(36);
    const nulls = sample.rows
      .filter((r) => r.assessmentScore === null)
      .map((r) => r.line);
    expect(nulls).toEqual([2, 4, 5, 7, 13, 19, 29, 35, 39, 47, 48]);
    expect(sample.rows.some((r) => r.issues.some((i) => i.startsWith("unreadable assessment score")))).toBe(
      false,
    );
  });

  it("conflicting same-person-same-job rows both survive, nothing merged", () => {
    const tara = sample.rows.filter((r) => r.email === "tara.reyes@example.com");
    expect(tara.map((r) => r.status)).toEqual(["New candidate", "Offer Sent"]);
    expect(tara.map((r) => r.line)).toEqual([24, 25]);
  });

  it("the only rows with issues are the 5 blank dates + 1 ambiguous date", () => {
    const withIssues = sample.rows
      .filter((r) => r.issues.length > 0)
      .map((r) => r.line)
      .sort((a, b) => a - b);
    expect(withIssues).toEqual([3, 4, 9, 20, 45, 46]);
  });

  it("spot row: Kai Lopez line 2 is fully typed with no issues", () => {
    const kai = sample.rows[0];
    expect(kai.line).toBe(2);
    expect(kai.candidateName).toBe("Kai Lopez");
    expect(kai.hiringManager).toBe("Dana Wu");
    expect(kai.status).toBe("Interview Scheduled");
    expect(kai.statusDate).toEqual({ year: 2026, month: 11, day: 10 });
    expect(kai.assessmentScore).toBeNull(); // blank score, no flag
    expect(kai.issues).toEqual([]);
  });

  it("spot row: Eli Kim line 45 — blank manager, blank date, typed score", () => {
    const eli = sample.rows.find((r) => r.line === 45)!;
    expect(eli.hiringManager).toBe("");
    expect(eli.status).toBe("Offer Sent");
    expect(eli.statusDate).toBeNull();
    expect(eli.assessmentScore).toBe(91);
    expect(eli.issues).toEqual(["blank status date"]);
  });
});
