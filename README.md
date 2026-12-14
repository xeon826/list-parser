# Stuck Candidates

One HTML file that turns the weekly Discovered applicant export into a
per-hiring-manager stuck-candidates list, with a ready-to-send email draft
for each manager.

## Why one HTML file, no install

The tool is a single self-contained HTML file: all the JavaScript and CSS are
inlined, so it runs from a double-click with no server, no install, and no
network connection. That is deliberate:

- The office manager's machine may not allow installs or local servers —
  a file she can double-click removes that whole class of problem.
- Applicant data never leaves her computer. The file is processed in the
  browser; nothing is uploaded anywhere, on any machine.
- One file moves however she moves: desktop, USB stick, email attachment.

## For the office manager — the Monday loop

1. Export last week's applicants from Discovered as a CSV.
2. Double-click `click-me.html`. It opens in your browser. If you received
   the file from someone, that is all you need — skip to step 3. (If you are
   building it from source, see the reviewer section below first.)
3. Drag the CSV onto the page, or click **Choose File** and pick it.
4. Read the **Data quality** panel first. It lists everything odd in the
   export: blank or placeholder values per column, duplicate rows, unreadable
   dates, unknown statuses. Nothing is fixed silently — the tool tells you
   and keeps going.
5. Open a manager's section. Every stuck candidate shows why they are stuck,
   how many days, and the suggested next action.
6. The threshold box starts at **7** — the customer's "more than a week" — so
   anyone sitting in one status longer than a week is flagged out of the box,
   with no interaction needed. Change the number to be stricter or looser;
   clear the box to switch the aging rule off. Rejected and Offer Sent
   candidates are never flagged for age — nobody chases a closed outcome.
7. Click **Copy email** on each manager's section and paste the draft into
   your email.

A few things the tool promises:

- Duplicates (same email and same job) are flagged and both rows are kept —
  deciding which one is real is your call, never the tool's.
- Placeholder junk ("N/A", "TBD", "-", and friends) counts as missing, not
  as a real value.
- The built-in sample (`sample-data.csv`) is only used in development; the
  file you open contains none of it.

What counts as "stuck", and why: that definition was written down before any
code — see [done-note.md](done-note.md).

## For the reviewer — running from source

Requirements: Node.js 20 or newer and npm. There are zero runtime
dependencies — dev tooling only (Vite, TypeScript, Vitest). From clone to
open file is one install and one build, well inside ten minutes.

```bash
npm install
npm run build
```

The build writes one file, `click-me.html`, to the repo root — double-click
it and it works offline. (`npm run dev` starts a dev server instead and
auto-loads `sample-data.csv` for convenience; the sample never ships in the
built file.)

```bash
npm run test
```

155 tests across 10 files, including a performance gate on a 10,000-row
file. What they cover, the browser checks against the built artifact, and
screenshots: [docs/verification.md](docs/verification.md).

## Project layout

```
click-me.html        the built tool (generated — never hand-edit)
index.html           dev entry page
src/csv.ts           hand-rolled CSV parser (pure, no DOM)
src/normalize.ts     header/status/date/score normalization (pure)
src/stuck.ts         stuck rules, duplicates, manager grouping, email drafts (pure)
src/ui-data.ts       page-only pure helpers (threshold parsing, quality entries)
src/main.ts          DOM wiring — the only file that touches the page
tests/               Vitest suite + CSV fixtures
docs/verification.md evidence: tests, browser checks, build checks
done-note.md         the "stuck" definition, written before any code
AGENTS.md            working rules for coding agents
```
