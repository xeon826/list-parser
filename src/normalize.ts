import type { CsvRecord } from "./csv";

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export const STATUS_VOCABULARY = [
  "Interview Scheduled",
  "Interview Requested",
  "Send Assessment",
  "Assessment Completed",
  "Offer Sent",
  "Rejected",
  "New candidate",
] as const;

export type StatusValue = (typeof STATUS_VOCABULARY)[number];

export interface NormalizedRow {
  line: number;
  /** Text cells stay exactly as written — blanks stay "", nothing is trimmed or fixed. */
  candidateName: string;
  email: string;
  jobTitle: string;
  hiringManager: string;
  /** Canonical vocabulary spelling on match; as-written when foreign; null when blank. */
  status: StatusValue | string | null;
  /** Parsed date, or null when blank/unreadable (the row's issues say which). */
  statusDate: CalendarDate | null;
  assessmentScore: number | null;
  /** Parser issues carried through + normalization issues, in encounter order. */
  issues: string[];
}

export interface NormalizationReport {
  /** Extra columns the tool has never seen, header text as written, in column order. */
  unknownColumns: string[];
  /** Columns whose normalized name appears more than once (first occurrence wins). */
  duplicateColumns: string[];
}

export interface NormalizedCsv {
  rows: NormalizedRow[];
  report: NormalizationReport;
}

type KnownField =
  | "candidateName"
  | "email"
  | "jobTitle"
  | "hiringManager"
  | "status"
  | "statusDate"
  | "assessmentScore";

const KNOWN_BY_NORM = new Map<string, KnownField>(
  [
    "candidateName:candidatename",
    "email:email",
    "jobTitle:jobtitle",
    "hiringManager:hiringmanager",
    "status:status",
    "statusDate:statusdate",
    "assessmentScore:assessmentscore",
  ].map((pair) => {
    const [field, norm] = pair.split(":");
    return [norm, field as KnownField];
  }),
);

/** Headers match loosely: case and spacing never matter. */
export function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, "");
}

const collapseWs = (raw: string): string => raw.trim().replace(/\s+/g, " ");

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

function validDate(year: number, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export interface DateParse {
  date: CalendarDate | null;
  issue: string | null;
}

/**
 * The three formats from the audit: 2026-11-10, 12 Nov 2026, and US
 * month-first 11/12/2026. Numeric dates read month-first; day-first only
 * when the first number cannot be a month. Both readings valid and
 * disagreeing keeps the US reading and flags the ambiguity. Blank or
 * unparseable dates become null and are reported.
 */
export function parseStatusDate(raw: string): DateParse {
  const s = raw.trim();
  if (s === "") return { date: null, issue: "blank status date" };

  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const y = +m[1];
    const mo = +m[2];
    const d = +m[3];
    if (!validDate(y, mo, d)) return { date: null, issue: unreadable(raw) };
    return { date: { year: y, month: mo, day: d }, issue: null };
  }

  m = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    const d = +m[1];
    const y = +m[3];
    if (mo === undefined || !validDate(y, mo, d)) {
      return { date: null, issue: unreadable(raw) };
    }
    return { date: { year: y, month: mo, day: d }, issue: null };
  }

  // Excel's month-first form: "Nov 12, 2026" — comma optional now, but the
  // day and year still need a separator (comma or space), no run-together dates.
  m = /^([A-Za-z]{3})\s+(\d{1,2})(?:,\s*|\s+)(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS[m[1].toLowerCase()];
    const d = +m[2];
    const y = +m[3];
    if (mo === undefined || !validDate(y, mo, d)) {
      return { date: null, issue: unreadable(raw) };
    }
    return { date: { year: y, month: mo, day: d }, issue: null };
  }

  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    const y = +m[3];
    const monthFirst = a <= 12 && validDate(y, a, b); // month a, day b
    const dayFirst = b <= 12 && validDate(y, b, a); // day a, month b
    if (monthFirst && dayFirst && a !== b) {
      return {
        date: { year: y, month: a, day: b }, // US reading wins
        issue: `ambiguous numeric date: "${raw}" (${iso(y, a, b)} or ${iso(y, b, a)})`,
      };
    }
    if (monthFirst) return { date: { year: y, month: a, day: b }, issue: null };
    if (dayFirst) return { date: { year: y, month: b, day: a }, issue: null };
    return { date: null, issue: unreadable(raw) };
  }

  return { date: null, issue: unreadable(raw) };
}

const unreadable = (raw: string): string => `unreadable status date: "${raw}"`;

const PLACEHOLDERS = new Set(["n/a", "na", "null", "tbd", "-", "unknown"]);

/**
 * Placeholder junk some exports write instead of leaving a cell blank.
 * Exact string match after trimming, case-insensitive — never substrings.
 * Callers scope it to the fields where identity matters (email) or
 * grouping matters (hiring manager).
 */
export function isPlaceholderValue(raw: string): boolean {
  return PLACEHOLDERS.has(raw.trim().toLowerCase());
}

const statusLookup = new Map<string, StatusValue>(
  STATUS_VOCABULARY.map((s) => [collapseWs(s).toLowerCase(), s]),
);

export function isKnownStatus(v: string | null): v is StatusValue {
  return v !== null && (STATUS_VOCABULARY as readonly string[]).includes(v);
}

export interface StatusParse {
  status: StatusValue | string | null;
  issue: string | null;
}

/** Case-insensitive match against the seven-value vocabulary; never fuzzy. */
export function normalizeStatus(raw: string): StatusParse {
  const key = collapseWs(raw).toLowerCase();
  if (key === "") return { status: null, issue: null };
  const canonical = statusLookup.get(key);
  if (canonical) return { status: canonical, issue: null };
  return { status: raw, issue: `unknown status: "${raw}"` };
}

export interface ScoreParse {
  score: number | null;
  issue: string | null;
}

export function parseScore(raw: string): ScoreParse {
  const s = raw.trim();
  if (s === "") return { score: null, issue: null };
  if (/^[+-]?\d+(\.\d+)?$/.test(s)) return { score: Number(s), issue: null };
  return { score: null, issue: `unreadable assessment score: "${raw}"` };
}

/**
 * Maps parsed CSV records onto typed rows using the header row (records[0]).
 * Column order is irrelevant; unknown columns are reported; a missing column
 * just means blank fields. The header record itself is consumed, not a row.
 */
export function normalizeCsv(records: CsvRecord[]): NormalizedCsv {
  const report: NormalizationReport = { unknownColumns: [], duplicateColumns: [] };
  if (records.length === 0) return { rows: [], report };

  const header = records[0];
  const fieldSlots = new Map<KnownField, number>(); // field -> first column index
  const colFields: (KnownField | null)[] = []; // per header column

  header.cells.forEach((cell, idx) => {
    const field = KNOWN_BY_NORM.get(normalizeHeader(cell));
    if (!field) {
      report.unknownColumns.push(cell);
      colFields.push(null);
      return;
    }
    if (fieldSlots.has(field)) {
      report.duplicateColumns.push(cell);
      colFields.push(null);
      return;
    }
    fieldSlots.set(field, idx);
    colFields.push(field);
  });

  const cellFor = (cells: string[], field: KnownField): string => {
    const idx = fieldSlots.get(field);
    return idx === undefined || idx >= cells.length ? "" : cells[idx];
  };

  const rows: NormalizedRow[] = records.slice(1).map((rec) => {
    const issues: string[] = [...rec.issues];
    if (rec.cells.length > header.cells.length) {
      issues.push(
        `row has more cells than the header (${rec.cells.length} > ${header.cells.length})`,
      );
    }

    const date = parseStatusDate(cellFor(rec.cells, "statusDate"));
    if (date.issue) issues.push(date.issue);
    const status = normalizeStatus(cellFor(rec.cells, "status"));
    if (status.issue) issues.push(status.issue);
    const score = parseScore(cellFor(rec.cells, "assessmentScore"));
    if (score.issue) issues.push(score.issue);

    return {
      line: rec.line,
      candidateName: cellFor(rec.cells, "candidateName"),
      email: cellFor(rec.cells, "email"),
      jobTitle: cellFor(rec.cells, "jobTitle"),
      hiringManager: cellFor(rec.cells, "hiringManager"),
      status: status.status,
      statusDate: date.date,
      assessmentScore: score.score,
      issues,
    };
  });

  return { rows, report };
}
