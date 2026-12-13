import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv";
import { normalizeCsv } from "../src/normalize";
import { buildStuckReport, daysBetween, renderManagerEmail } from "../src/stuck";

const TODAY = { year: 2026, month: 12, day: 7 };
const HEADER =
  "Candidate Name,Email,Job Title,Hiring Manager,Status,Status Date,Assessment Score";

function run(csv: string, threshold: number | null = null) {
  return buildStuckReport(normalizeCsv(parseCsv(csv)).rows, TODAY, threshold);
}

describe("daysBetween", () => {
  it("counts calendar days across months, same day is 0", () => {
    expect(daysBetween(TODAY, { year: 2026, month: 11, day: 12 })).toBe(25);
    expect(daysBetween(TODAY, { year: 2026, month: 11, day: 30 })).toBe(7);
    expect(daysBetween(TODAY, { ...TODAY })).toBe(0);
  });

  it("stays honest on future dates (negative), no clamping", () => {
    expect(daysBetween(TODAY, { year: 2026, month: 12, day: 10 })).toBe(-3);
  });
});

describe("stuck rules", () => {
  it("rule 1: Assessment Completed is stuck with the call-to-action", () => {
    const { allRows } = run(
      HEADER + "\nRosa,r@x.com,HVAC,Mike Torres,Assessment Completed,2026-11-12,85",
    );
    expect(allRows[0].stuck).toBe(true);
    expect(allRows[0].reasons).toEqual(["finished the assessment and nobody called"]);
    expect(allRows[0].actions).toEqual(["call them about the next step"]);
    expect(allRows[0].daysStuck).toBe(25);
  });

  it("rule 2: Interview Requested is stuck; Interview Scheduled is not", () => {
    const { allRows } = run(
      HEADER +
        "\nA,a@x.com,Job,M,Interview Requested,2026-11-15,70\nB,b@x.com,Job,M,Interview Scheduled,2026-11-15,70",
    );
    expect(allRows[0].stuck).toBe(true);
    expect(allRows[0].reasons).toEqual(["invited to interview but it never got booked"]);
    expect(allRows[1].stuck).toBe(false);
    expect(allRows[1].daysStuck).toBe(22);
  });

  it("rule 3: missing or unreadable date is stuck regardless of status — even Rejected or Offer Sent", () => {
    const { allRows } = run(
      HEADER +
        "\nA,a@x.com,Job,M,Offer Sent,,91\nB,b@x.com,Job,M,Rejected,not-a-date,64",
    );
    for (const row of allRows) {
      expect(row.stuck).toBe(true);
      expect(row.statusDate).toBeNull();
      expect(row.reasons).toEqual(["status date is missing or unreadable"]);
      expect(row.daysStuck).toBeNull();
    }
  });

  it("rule 4: blank status is stuck, days still computed from the date", () => {
    const { allRows } = run(HEADER + "\nA,a@x.com,Job,M,,2026-11-15,70");
    expect(allRows[0].stuck).toBe(true);
    expect(allRows[0].reasons).toEqual(["status field is blank"]);
    expect(allRows[0].daysStuck).toBe(22);
  });

  it("rules stack: Interview Requested with a blank date lists both reasons in order", () => {
    const { allRows } = run(HEADER + "\nA,a@x.com,Job,M,Interview Requested,,70");
    expect(allRows[0].reasons).toEqual([
      "invited to interview but it never got booked",
      "status date is missing or unreadable",
    ]);
    expect(allRows[0].actions).toEqual([
      "chase up the interview booking",
      "check the tracker for their last update and put a real date in",
    ]);
  });

  it("a foreign status is flagged by normalization but fires no stuck rule", () => {
    const { allRows } = run(HEADER + "\nA,a@x.com,Job,M,On Hold,2026-11-15,70");
    expect(allRows[0].stuck).toBe(false);
    expect(allRows[0].status).toBe("On Hold");
  });

  it("daysStuck lands on every row, stuck or not", () => {
    const { allRows } = run(
      HEADER +
        "\nA,a@x.com,Job,M,Offer Sent,2026-11-20,91\nB,b@x.com,Job,M,New candidate,,64",
    );
    expect(allRows[0].daysStuck).toBe(17);
    expect(allRows[0].stuck).toBe(false);
    expect(allRows[1].daysStuck).toBeNull();
  });
});

describe("optional rule 5 — too long in one status", () => {
  const aged = HEADER + "\nA,a@x.com,Job,M,Interview Scheduled,2026-11-10,70"; // 27 days

  it("threshold null keeps the rule off", () => {
    const { allRows } = run(aged);
    expect(allRows[0].stuck).toBe(false);
    expect(allRows[0].reasons).toEqual([]);
  });

  it("a row past the threshold is stuck with the aging reason", () => {
    const { allRows } = run(aged, 7);
    expect(allRows[0].stuck).toBe(true);
    expect(allRows[0].reasons).toEqual([
      "in this status for 27 days — over the 7-day limit",
    ]);
    expect(allRows[0].actions).toEqual([
      "check in on this candidate and either move them forward or close them out",
    ]);
  });

  it("'more than N days' is strict: exactly N days is not stuck", () => {
    const exact = HEADER + "\nA,a@x.com,Job,M,Interview Scheduled,2026-11-30,70"; // 7 days
    const { allRows } = run(exact, 7);
    expect(allRows[0].daysStuck).toBe(7);
    expect(allRows[0].stuck).toBe(false);
  });

  it("rule 5 never fires for Rejected or Offer Sent — nobody acts on a dead status", () => {
    const { allRows } = run(
      HEADER +
        "\nA,a@x.com,Job,M,Offer Sent,2026-11-10,91\nB,b@x.com,Job,M,Rejected,2026-11-10,64",
    );
    for (const row of allRows) {
      expect(row.daysStuck).toBe(27);
      expect(row.stuck).toBe(false);
      expect(row.reasons).toEqual([]);
    }
  });

  it("the exclusion holds at the boundary too: exactly N days, still not stuck", () => {
    const { allRows } = run(
      HEADER +
        "\nA,a@x.com,Job,M,Offer Sent,2026-11-30,91\nB,b@x.com,Job,M,Rejected,2026-11-30,64",
    );
    for (const row of allRows) {
      expect(row.daysStuck).toBe(7);
      expect(row.stuck).toBe(false);
    }
  });

  it("rule 3 still applies to Rejected and Offer Sent — the exclusion is rule 5 only", () => {
    const { allRows } = run(HEADER + "\nA,a@x.com,Job,M,Rejected,,64");
    expect(allRows[0].stuck).toBe(true);
    expect(allRows[0].reasons).toEqual(["status date is missing or unreadable"]);
  });

  it("the aging rule cannot fire without a date (rule 3 already covers that row)", () => {
    const { allRows } = run(HEADER + "\nA,a@x.com,Job,M,Interview Scheduled,,70", 7);
    expect(allRows[0].reasons).toEqual(["status date is missing or unreadable"]);
  });

  it("rules stack: Assessment Completed old enough hits both rules", () => {
    const { allRows } = run(
      HEADER + "\nA,a@x.com,Job,M,Assessment Completed,2026-11-10,70",
      7,
    );
    expect(allRows[0].reasons).toEqual([
      "finished the assessment and nobody called",
      "in this status for 27 days — over the 7-day limit",
    ]);
  });
});

describe("duplicates — same email and same job, reported only", () => {
  it("same email and job forms one group with both lines; both rows stay everywhere", () => {
    const { allRows, sections, duplicates } = run(
      HEADER +
        "\nHana,h@x.com,HVAC,Mike Torres,Assessment Completed,2026-11-12,64\nHana,h@x.com,HVAC,Mike Torres,Assessment Completed,2026-11-12,64",
    );
    expect(duplicates).toEqual([{ email: "h@x.com", jobTitle: "HVAC", lines: [2, 3] }]);
    expect(allRows.map((r) => r.line)).toEqual([2, 3]);
    expect(sections[0].rows).toHaveLength(2);
    expect(allRows[0].duplicateLines).toEqual([3]);
    expect(allRows[1].duplicateLines).toEqual([2]);
  });

  it("same email on two different jobs is NOT a duplicate", () => {
    const { duplicates } = run(
      HEADER +
        "\nR,r@x.com,Plumber,M,Offer Sent,2026-11-12,85\nR,r@x.com,HVAC,M,Offer Sent,2026-11-12,85",
    );
    expect(duplicates).toEqual([]);
  });

  it("blank email or blank job never counts as a duplicate", () => {
    const { duplicates } = run(
      HEADER +
        "\nA,,Job,M,Offer Sent,2026-11-12,85\nA,,Job,M,Offer Sent,2026-11-12,85" +
        "\nB,b@x.com,,M,Offer Sent,2026-11-12,85\nB,b@x.com,,M,Offer Sent,2026-11-12,85",
    );
    expect(duplicates).toEqual([]);
  });

  it("matching is case- and whitespace-insensitive on email and job", () => {
    const { duplicates } = run(
      HEADER +
        "\nA, KAI@X.COM ,Job,M,Offer Sent,2026-11-12,85\nA,kai@x.com,Job,M,Offer Sent,2026-11-12,85",
    );
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].lines).toEqual([2, 3]);
  });

  it("non-identical rows can still be duplicates (different statuses), both kept unmerged", () => {
    const { duplicates, allRows } = run(
      HEADER +
        "\nT,t@x.com,HVAC,M,New candidate,2026-11-30,85\nT,t@x.com,HVAC,M,Offer Sent,2026-11-24,85",
    );
    expect(duplicates).toEqual([{ email: "t@x.com", jobTitle: "HVAC", lines: [2, 3] }]);
    expect(allRows[0].stuck).toBe(false);
    expect(allRows[1].stuck).toBe(false);
  });
});

describe("grouping and manager sections", () => {
  const csv =
    HEADER +
    "\nA,a@x.com,Job,Zoe,Assessment Completed,2026-11-12,70" +
    "\nB,b@x.com,Job,Adam,Interview Requested,2026-11-15,70" +
    "\nC,c@x.com,Job,,Assessment Completed,2026-11-12,70" +
    "\nD,d@x.com,Job,Adam,Assessment Completed,2026-11-20,70";

  it("groups per manager alphabetically, blank-manager section last, line order inside", () => {
    const { sections, stuckCount } = run(csv);
    expect(stuckCount).toBe(4);
    expect(sections.map((s) => s.hiringManager)).toEqual(["Adam", "Zoe", ""]);
    expect(sections[0].rows.map((r) => r.line)).toEqual([3, 5]);
    expect(sections[1].rows.map((r) => r.line)).toEqual([2]);
    expect(sections[2].rows.map((r) => r.line)).toEqual([4]);
  });

  it("a manager whose people are all fine gets no section at all", () => {
    const { sections } = run(HEADER + "\nA,a@x.com,Job,M,Offer Sent,2026-11-20,70");
    expect(sections).toEqual([]);
  });
});

describe("placeholder junk values", () => {
  it("placeholder emails never form duplicate groups — two N/A emails, same job", () => {
    const { duplicates } = run(
      HEADER +
        "\nA,N/A,Job,M,Offer Sent,2026-11-12,85\nB,N/A,Job,M,Offer Sent,2026-11-12,85",
    );
    expect(duplicates).toEqual([]);
  });

  it("any junk placeholder as email is skipped, mixed case and padded", () => {
    const { duplicates } = run(
      HEADER +
        "\nA, TBD ,Job,M,Offer Sent,2026-11-12,85\nB,tbd,Job,M,Offer Sent,2026-11-12,85",
    );
    expect(duplicates).toEqual([]);
  });

  it("placeholder job titles break duplicate matching like blank ones", () => {
    const { duplicates } = run(
      HEADER +
        "\nA,real@x.com,N/A,M,Offer Sent,2026-11-12,85\nB,real@x.com,N/A,M,Offer Sent,2026-11-12,85",
    );
    expect(duplicates).toEqual([]);
  });

  it("real email and real job still duplicate normally alongside placeholder rows", () => {
    const { duplicates } = run(
      HEADER +
        "\nA,real@x.com,N/A,M,Offer Sent,2026-11-12,85\nB,real@x.com,N/A,M,Offer Sent,2026-11-12,85" +
        "\nC,real@x.com,Job,M,Offer Sent,2026-11-12,85\nD,real@x.com,Job,M,Offer Sent,2026-11-12,85",
    );
    expect(duplicates).toEqual([
      { email: "real@x.com", jobTitle: "Job", lines: [4, 5] },
    ]);
  });

  it("placeholder emails do not hide real duplicates", () => {
    const { duplicates } = run(
      HEADER +
        "\nA,real@x.com,Job,M,Offer Sent,2026-11-12,85\nB,real@x.com,Job,M,Offer Sent,2026-11-12,85" +
        "\nC,N/A,Job,M,Offer Sent,2026-11-12,85\nD,N/A,Job,M,Offer Sent,2026-11-12,85",
    );
    expect(duplicates).toEqual([
      { email: "real@x.com", jobTitle: "Job", lines: [2, 3] },
    ]);
  });

  it("a placeholder manager groups into the blank-manager section, raw text kept on the row", () => {
    const { allRows, sections } = run(
      HEADER + "\nA,a@x.com,Job,N/A,Assessment Completed,2026-11-12,70",
    );
    expect(sections.map((s) => s.hiringManager)).toEqual([""]);
    expect(sections[0].rows[0].hiringManager).toBe("N/A");
    expect(sections[0].rows[0].stuck).toBe(true);
  });

  it("Unknown manager counts as missing too; real managers keep their own sections", () => {
    const { allRows, sections } = run(
      HEADER +
        "\nA,a@x.com,Job,Unknown,Assessment Completed,2026-11-12,70" +
        "\nB,b@x.com,Job,Mike Torres,Assessment Completed,2026-11-12,70",
    );
    expect(sections.map((s) => s.hiringManager)).toEqual(["Mike Torres", ""]);
    expect(allRows[0].hiringManager).toBe("Unknown");
    expect(allRows[1].hiringManager).toBe("Mike Torres");
  });
});

describe("renderManagerEmail", () => {
  it("renders the full plain-text draft for a single candidate", () => {
    const { sections } = run(
      HEADER + "\nHana,h@x.com,HVAC,Mike Torres,Assessment Completed,2026-11-12,64",
    );
    expect(renderManagerEmail(sections[0], TODAY)).toEqual(
      [
        "To: Mike Torres",
        "Subject: Stuck candidates — week of 2026-12-07",
        "",
        "Hi Mike Torres,",
        "",
        "1 candidate is stuck:",
        "",
        "1. Hana (HVAC)",
        "   Why: finished the assessment and nobody called",
        "   Stuck: 25 days",
        "   Next: call them about the next step",
        "",
        "Reply to this email or update the tracker directly.",
      ].join("\n"),
    );
  });

  it("plural wording, reasons and actions joined with semicolons, unknown days", () => {
    const { sections } = run(
      HEADER +
        "\nA,a@x.com,Job,M,Interview Requested,,70\nB,b@x.com,Job,M,Offer Sent,,91",
    );
    const email = sections[0].email;
    expect(email).toContain("2 candidates are stuck:");
    expect(email).toContain(
      "Why: invited to interview but it never got booked; status date is missing or unreadable",
    );
    expect(email).toContain("Stuck: unknown");
    expect(email).toContain(
      "Next: chase up the interview booking; check the tracker for their last update and put a real date in",
    );
  });

  it("the blank-manager draft addresses nobody by name", () => {
    const { sections } = run(HEADER + "\nC,c@x.com,Job,,Assessment Completed,2026-11-12,70");
    const email = sections[0].email;
    expect(email).toContain("To: (no hiring manager on file)");
    expect(email).toContain("Hi,");
    expect(email).not.toContain("Hi ,");
  });

  it("notes duplicate rows inside the email — both kept, both listed", () => {
    const { sections } = run(
      HEADER +
        "\nH,h@x.com,HVAC,Mike Torres,Assessment Completed,2026-11-12,64\nH,h@x.com,HVAC,Mike Torres,Assessment Completed,2026-11-12,64",
    );
    const email = sections[0].email;
    expect(email).toContain("2 candidates are stuck:");
    expect(email).toContain("Note: same email and job also on line 3");
    expect(email).toContain("Note: same email and job also on line 2");
  });

  it("placeholders for blank name and blank job title", () => {
    const { sections } = run(HEADER + "\n,a@x.com,,M,Assessment Completed,2026-11-12,70");
    expect(sections[0].email).toContain("1. (no name on file) (no job title)");
  });
});
