# Verification evidence

Everything below was run against this repository on 2026-12-13. Commands are
reproducible: `npm install && npm run test && npm run build`.

## Test suite

`npm run test` — **155 tests, 10 files, all passing**:

| File | Tests | Covers |
| --- | --- | --- |
| `tests/csv.test.ts` | 28 | The parser: quoted fields, escaped quotes, commas and newlines inside quotes, CRLF / LF / lone-CR endings, mixed endings in one file, genuinely blank lines skipped (whitespace-only lines kept as data), UTF-8 BOM stripped (and left alone mid-file), empty fields preserved, unclosed quotes and text-after-quote flagged not dropped, record start-line tracking, 10,000-row unit run |
| `tests/fixtures.test.ts` | 11 | `tests/fixtures/messy.csv` (BOM, CRLF base with LF and CR rows, all date formats, blank manager/date/score cells, exact duplicate pair, quoted-comma title, ragged 8-cell row with a multiline escaped-quote note) and the untouched `sample-data.csv` (48 records on lines 1–48, all 7 cells, zero parse issues) |
| `tests/normalize.test.ts` | 37 | Header matching ignoring case/spacing/order; unknown columns reported; missing columns become blank fields; duplicate columns use first occurrence and are reported; the seven-status vocabulary matched case-insensitively with canonical spelling, foreign statuses kept as written and flagged (no fuzzy matching); all four date formats — ISO, `D Mon YYYY`, `Mon D, YYYY` (comma optional, no run-together dates), US month-first numeric with day-first only when the first number cannot be a month, ambiguity flags on disagreeing readings, calendar validation incl. leap years; score parsing; the placeholder predicate; rows longer/shorter than the header; parser issues carried through |
| `tests/normalize.pipeline.test.ts` | 15 | Parse → normalize against the messy fixture and the real sample: all statuses canonical, exactly one ambiguous numeric date (line 9, `11/12/2026`, kept as Nov 12), the five blank status dates are exactly lines 3, 4, 20, 45, 46, 36 numeric / 11 null scores, conflicting duplicate rows both survive |
| `tests/stuck.test.ts` | 36 | The four stuck rules and their stacking order; rule 5 strictness (exactly N days is not stuck, null threshold = off, Rejected/Offer Sent excluded incl. the boundary, rule 3 still reaches them); duplicates = same email + same job, case/whitespace-insensitive, blank or placeholder email/job never counts, both rows kept; placeholder managers group into the blank-manager section with raw text preserved; grouping alphabetical with the blank section last; full email-draft snapshot, plural/blank variants, duplicate notes inside drafts |
| `tests/stuck.pipeline.test.ts` | 13 | The sample through the whole rules layer: 16 stuck at threshold off (Dana Wu 6, Mike Torres 6, blank-manager 4) with exact line lists, threshold 30 → unchanged, threshold 7 → 36 stuck with the 11 escapes named (two exactly-7-day rows, nine Rejected/Offer Sent rows), the three duplicate groups exact, days-stuck spot checks, and the shipped-default test: at threshold 7 Kai Lopez and Sam Santos land in Dana Wu's section with their real day counts (27 and 23) |
| `tests/ui-data.test.ts` | 10 | Threshold input: blank/invalid/under-1 = rule off, valid values floor to whole days; the shipped index.html default (value 7) so the aging rule is on out of the box; quality-entry collection incl. the per-column blank-or-placeholder summaries (name, email, job, manager, status — only non-zero columns) |
| `tests/perf.test.ts` | 1 | Full pipeline (parse → normalize → stuck report) on a deterministic 10,000-row mix — all four date formats, all seven statuses, five managers incl. blank and placeholder, blank scores, duplicate pairs every 500 rows — **observed 71 ms**, hard limit 1500 ms; fails the suite on regression |
| `tests/errors.test.ts` | 2 | Page error formatting helper |
| `tests/placeholder.test.ts` | 2 | File-received placeholder line |

The real `sample-data.csv` is exercised as a fixture in three different test
files and is never modified by the tool or the tests.

## Browser checks — built artifact, from a double-click

All of the following ran against the **generated repo-root `click-me.html`**
opened from `file://` in a real Chromium browser (headless, no dev-server
involved):

- **Empty state**: the built file contains no data and no auto-loading —
  zero sections before any file is dropped.
- **Real sample upload** (the actual `sample-data.csv` bytes, dropped onto
  the zone, at the shipped default threshold of 7): three manager sections —
  "Dana Wu — 16 stuck", "Mike Torres — 13 stuck", "(no hiring manager) —
  9 stuck"; info line "47 rows — 38 stuck in 3 manager sections — 3 duplicate
  groups"; quality panel "10 flagged items", leading with "hiring manager:
  blank or placeholder on 10 rows".
- **Default threshold — Fletcher's gap closed**: the box ships at 7, so the
  aging rule is on with zero interaction, and Kai Lopez and Sam Santos appear
  in Dana Wu's section (screenshot 07). The live run date is 2026-12-13, so
  their day counts are 33 and 29; the deterministic unit census is 36 stuck
  at the fixed 2026-12-07 date — each correct for its own "today".
  `0` and `abc` in the box switch the rule off (16 stuck). No file re-read
  happens on threshold changes.
- **Clipboard**: the copy button captured the exact email draft ("To: Mike
  Torres …", correct candidate count), with an `execCommand` fallback wired
  for contexts without the async clipboard API.
- **10,000-row upload**: one section with 10,000 stuck rows renders capped
  at 500 table rows plus "Show more (9500 hidden)"; clicking reveals the
  next 500; the page stays responsive throughout; the quality panel reports
  "No data-quality issues found." on the clean synthetic file.

## Build checks — the shipped artifact

- `npm run build` emits one file: `dist/index.html` (27.36 kB), copied to the
  repo root as `click-me.html` — a single self-contained HTML file with the
  app JS and CSS inlined (one inline `<script type="module">`, inline
  `<style>`, zero external references; greps for `src="`, `<link `, and
  `https?://` in the artifact return no hits).
- `grep sample-data` in the artifact: **0 matches** — the dev-mode sample
  auto-load is statically dead in the build.
- `grep innerHTML` across `src/` and the artifact: **0 matches** — all CSV
  content reaches the DOM via `textContent`.
- Render cap: 500 rows per section and per quality-panel page, with Show more
  paging, verified against the 10k upload above.

## Screenshots

Taken from the built artifact (the styling pass and the current build):

| File | Shows |
| --- | --- |
| `screenshots/01-empty-state.png` | Empty state — drop zone, threshold control, no data |
| `screenshots/02-loaded-overview.png` | Loaded overview — quality panel and manager sections |
| `screenshots/03-quality-panel.png` | The amber data-quality panel, open |
| `screenshots/04-loaded-baseline.png` | Loaded baseline (threshold off) — file info, quality summary, closed cards |
| `screenshots/05-manager-section-table.png` | An open manager section with the stuck-candidates table |
| `screenshots/06-table-scrolled.png` | The table scrolled to its lower rows |
| `screenshots/07-dana-section-default.png` | Dana Wu's section at the shipped default threshold (7) — Kai Lopez and Sam Santos both flagged for age |
