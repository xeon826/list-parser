import type { CalendarDate, NormalizedRow } from "./normalize";
import { isPlaceholderValue } from "./normalize";

export interface StuckRow {
  line: number;
  candidateName: string;
  email: string;
  jobTitle: string;
  hiringManager: string;
  status: string | null;
  statusDate: CalendarDate | null;
  /** today − statusDate in calendar days; null when there is no date. Display only. */
  daysStuck: number | null;
  stuck: boolean;
  reasons: string[];
  actions: string[];
  /** Other lines with the same email + job — duplicates are reported, never merged. */
  duplicateLines: number[];
}

export interface ManagerSection {
  hiringManager: string; // "" = the no-manager section
  rows: StuckRow[];
  email: string;
}

export interface DuplicateGroup {
  email: string;
  jobTitle: string;
  lines: number[];
}

export interface StuckReport {
  /** Every input row in line order, with daysStuck and rule results — nothing disappears. */
  allRows: StuckRow[];
  /** Stuck rows grouped per manager, alphabetical; the blank-manager section is last. */
  sections: ManagerSection[];
  duplicates: DuplicateGroup[];
  stuckCount: number;
}

export const REASONS = {
  assessmentNotCalled: "finished the assessment and nobody called",
  interviewNotBooked: "invited to interview but it never got booked",
  dateMissing: "status date is missing or unreadable",
  statusBlank: "status field is blank",
} as const;

const ACTIONS: Record<string, string> = {
  [REASONS.assessmentNotCalled]: "call them about the next step",
  [REASONS.interviewNotBooked]: "chase up the interview booking",
  [REASONS.dateMissing]:
    "check the tracker for their last update and put a real date in",
  [REASONS.statusBlank]: "set their current status in the tracker",
};

/** Calendar-day difference; honest on future dates (negative), never clamped. */
export function daysBetween(today: CalendarDate, date: CalendarDate): number {
  const utc = (d: CalendarDate) => Date.UTC(d.year, d.month - 1, d.day);
  return Math.round((utc(today) - utc(date)) / 86_400_000);
}

const isoDate = (d: CalendarDate): string =>
  `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

interface RuleHit {
  reason: string;
  action: string;
}

/**
 * The four rules from done-note.md, in its order, plus the optional
 * aged-in-status rule. The aging rule fires only when a threshold is given
 * (null = off) and only strictly past it ("more than N days"); it cannot
 * fire without a date — the missing-date rule already covers that row.
 */
function evaluateRules(
  row: NormalizedRow,
  daysStuck: number | null,
  threshold: number | null,
): RuleHit[] {
  const hits: RuleHit[] = [];
  if (row.status === "Assessment Completed") {
    hits.push({
      reason: REASONS.assessmentNotCalled,
      action: ACTIONS[REASONS.assessmentNotCalled],
    });
  }
  if (row.status === "Interview Requested") {
    hits.push({
      reason: REASONS.interviewNotBooked,
      action: ACTIONS[REASONS.interviewNotBooked],
    });
  }
  if (row.statusDate === null) {
    hits.push({
      reason: REASONS.dateMissing,
      action: ACTIONS[REASONS.dateMissing],
    });
  }
  if (row.status === null) {
    hits.push({
      reason: REASONS.statusBlank,
      action: ACTIONS[REASONS.statusBlank],
    });
  }
  // Rule 5 skips Rejected and Offer Sent: terminal statuses — nobody needs to
  // act on age. Rules 1-4 still apply to them.
  if (
    threshold !== null &&
    daysStuck !== null &&
    daysStuck > threshold &&
    row.status !== "Rejected" &&
    row.status !== "Offer Sent"
  ) {
    hits.push({
      reason: `in this status for ${daysStuck} days — over the ${threshold}-day limit`,
      action: "check in on this candidate and either move them forward or close them out",
    });
  }
  return hits;
}

/**
 * Same email + same job = duplicate. Blank email or job never counts —
 * identity is not established. Comparison is case- and whitespace-
 * insensitive; the report keeps the email/job text as first written.
 */
function findDuplicates(rows: NormalizedRow[]): {
  groups: DuplicateGroup[];
  byLine: Map<number, number[]>;
} {
  const groups = new Map<
    string,
    { email: string; jobTitle: string; lines: number[] }
  >();
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    // Blank or placeholder email — identity not established, never a duplicate.
    if (email === "" || isPlaceholderValue(row.email)) continue;
    const job = row.jobTitle.trim().toLowerCase();
    // Blank or placeholder job — same rule as the email side: no identity, no group.
    if (job === "" || isPlaceholderValue(row.jobTitle)) continue;
    const key = `${email}\u0000${job}`;
    const group = groups.get(key);
    if (group) group.lines.push(row.line);
    else groups.set(key, { email: row.email, jobTitle: row.jobTitle, lines: [row.line] });
  }
  const real = [...groups.values()].filter((g) => g.lines.length > 1);
  const byLine = new Map<number, number[]>();
  for (const group of real) {
    for (const line of group.lines) {
      byLine.set(
        line,
        group.lines.filter((l) => l !== line),
      );
    }
  }
  return { groups: real, byLine };
}

export interface EmailSection {
  hiringManager: string;
  rows: StuckRow[];
}

export function renderManagerEmail(section: EmailSection, today: CalendarDate): string {
  const noManager = section.hiringManager === "";
  const name = (row: StuckRow) =>
    row.candidateName === "" ? "(no name on file)" : row.candidateName;
  const job = (row: StuckRow) => (row.jobTitle === "" ? "no job title" : row.jobTitle);

  const out: string[] = [];
  out.push(`To: ${noManager ? "(no hiring manager on file)" : section.hiringManager}`);
  out.push(`Subject: Stuck candidates — week of ${isoDate(today)}`);
  out.push("");
  out.push(noManager ? "Hi," : `Hi ${section.hiringManager},`);
  out.push("");
  const n = section.rows.length;
  out.push(n === 1 ? "1 candidate is stuck:" : `${n} candidates are stuck:`);
  out.push("");
  section.rows.forEach((row, i) => {
    out.push(`${i + 1}. ${name(row)} (${job(row)})`);
    out.push(`   Why: ${row.reasons.join("; ")}`);
    out.push(`   Stuck: ${row.daysStuck === null ? "unknown" : `${row.daysStuck} days`}`);
    out.push(`   Next: ${row.actions.join("; ")}`);
    if (row.duplicateLines.length > 0) {
      const siblings = row.duplicateLines.join(", ");
      const plural = row.duplicateLines.length > 1 ? "s" : "";
      out.push(
        `   Note: same email and job also on line${plural} ${siblings} — both rows kept, deciding which is real is your call`,
      );
    }
    out.push("");
  });
  out.push("Reply to this email or update the tracker directly.");
  return out.join("\n");
}

export function buildStuckReport(
  rows: NormalizedRow[],
  today: CalendarDate,
  stuckThreshold: number | null,
): StuckReport {
  const { groups, byLine } = findDuplicates(rows);

  const allRows: StuckRow[] = rows.map((row) => {
    const daysStuck = row.statusDate ? daysBetween(today, row.statusDate) : null;
    const hits = evaluateRules(row, daysStuck, stuckThreshold);
    return {
      line: row.line,
      candidateName: row.candidateName,
      email: row.email,
      jobTitle: row.jobTitle,
      hiringManager: row.hiringManager,
      status: row.status,
      statusDate: row.statusDate,
      daysStuck,
      stuck: hits.length > 0,
      reasons: hits.map((h) => h.reason),
      actions: hits.map((h) => h.action),
      duplicateLines: byLine.get(row.line) ?? [],
    };
  });

  const stuck = allRows.filter((r) => r.stuck);
  const byManager = new Map<string, StuckRow[]>();
  for (const row of stuck) {
    // Placeholder managers ("N/A", "Unknown", ...) are missing managers — they
    // group into the blank-manager section. The raw text stays on the row.
    const key =
      row.hiringManager.trim() === "" || isPlaceholderValue(row.hiringManager)
        ? ""
        : row.hiringManager;
    const list = byManager.get(key);
    if (list) list.push(row);
    else byManager.set(key, [row]);
  }

  // Grouping uses the manager text exactly as written — two spellings are two
  // sections, visible to her, never silently merged.
  const named = [...byManager.keys()]
    .filter((manager) => manager !== "")
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const sections: ManagerSection[] = named.map((manager) => {
    const core: EmailSection = { hiringManager: manager, rows: byManager.get(manager)! };
    return { ...core, email: renderManagerEmail(core, today) };
  });
  if (byManager.has("")) {
    const core: EmailSection = { hiringManager: "", rows: byManager.get("")! };
    sections.push({ ...core, email: renderManagerEmail(core, today) });
  }

  return { allRows, sections, duplicates: groups, stuckCount: stuck.length };
}
