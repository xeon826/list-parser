import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/csv";
import { normalizeCsv } from "../src/normalize";
import { buildStuckReport } from "../src/stuck";

const TODAY = { year: 2026, month: 12, day: 7 };
const HEADER =
  "Candidate Name,Email,Job Title,Hiring Manager,Status,Status Date,Assessment Score";

/** Deterministic 10k-row mix: all four date formats, all seven statuses,
 *  several managers incl. blank and placeholder, blank scores, real
 *  duplicate pairs every 500 rows. */
function buildBigCsv(rowCount: number): string {
  const managers = ["Dana Wu", "Mike Torres", "Priya Patel", "", "N/A"];
  const statuses = [
    "Interview Scheduled",
    "Interview Requested",
    "Send Assessment",
    "Assessment Completed",
    "Offer Sent",
    "Rejected",
    "New candidate",
  ];
  const dates = ["2026-11-01", "15 Nov 2026", "11/20/2026", "Nov 25, 2026"];
  const lines: string[] = [HEADER];
  for (let i = 1; i <= rowCount; i++) {
    const duplicate = i % 500 === 0;
    const email = `candidate${duplicate ? i - 1 : i}@example.com`;
    const job = `Job ${duplicate ? (i - 1) % 8 : i % 8}`;
    const manager = managers[i % managers.length];
    const status = statuses[i % statuses.length];
    const date = dates[i % dates.length];
    const score = i % 10 === 0 ? "" : String(50 + (i % 50));
    lines.push(`Candidate ${i},${email},${job},${manager},${status},${date},${score}`);
  }
  return lines.join("\r\n");
}

describe("full pipeline performance", () => {
  it("10k rows through parse, normalize, and the stuck report stay under the limit", () => {
    const csv = buildBigCsv(10000);
    const started = performance.now();
    const records = parseCsv(csv);
    const normalized = normalizeCsv(records);
    const report = buildStuckReport(normalized.rows, TODAY, 7);
    const elapsed = performance.now() - started;

    // Correctness spot checks so the timing run still proves the work happened.
    expect(normalized.rows).toHaveLength(10000);
    expect(report.allRows).toHaveLength(10000);
    expect(report.stuckCount).toBeGreaterThan(0);
    expect(report.duplicates.length).toBeGreaterThan(0);

    // Limit: fails the suite on algorithmic regressions. Observed on this
    // machine: well under half the budget — headroom is deliberate.
    console.log(`full pipeline on 10k rows: ${Math.round(elapsed)} ms`);
    expect(elapsed).toBeLessThan(1500);
  });
});
