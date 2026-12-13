import type { NormalizationReport, NormalizedRow } from "./normalize";
import type { DuplicateGroup } from "./stuck";

export interface QualityEntry {
  kind: "column" | "duplicate" | "row";
  /** Physical line for row entries; null for file-level entries. */
  line: number | null;
  text: string;
}

/**
 * The days-threshold box: blank means the rule is off, and so does anything
 * invalid or under 1. Valid numbers floor to whole days.
 */
export function parseThresholdInput(raw: string): number | null {
  const s = raw.trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const days = Math.floor(n);
  return days >= 1 ? days : null;
}

/**
 * Everything the layers flagged, in reporting order: file-level column
 * findings, duplicate groups, then per-row flags in line order.
 */
export function collectQualityEntries(
  report: NormalizationReport,
  rows: NormalizedRow[],
  duplicates: DuplicateGroup[],
): QualityEntry[] {
  const entries: QualityEntry[] = [];
  for (const col of report.unknownColumns) {
    entries.push({ kind: "column", line: null, text: `unknown column: "${col}"` });
  }
  for (const col of report.duplicateColumns) {
    entries.push({
      kind: "column",
      line: null,
      text: `duplicate column: "${col}" — first occurrence wins`,
    });
  }
  for (const group of duplicates) {
    entries.push({
      kind: "duplicate",
      line: null,
      text: `duplicate: ${group.email} + ${group.jobTitle} on lines ${group.lines.join(", ")}`,
    });
  }
  for (const row of rows) {
    if (row.issues.length > 0) {
      entries.push({
        kind: "row",
        line: row.line,
        text: `line ${row.line}: ${row.issues.join("; ")}`,
      });
    }
  }
  return entries;
}
