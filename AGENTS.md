This tool takes the weekly applicant CSV export from Discovered and turns it into a stuck-candidates list for each hiring manager. The customer is a 60-person home-services company. instructions.txt has the full brief, and done-note.md is where stuck and done are defined. Read both before doing anything.

- The stack is TypeScript and Vite, with no runtime dependencies. The build output is a single self-contained HTML file with all the JavaScript and CSS inlined, so it opens from a double-click with no server. It's called click-me.html. That root file is GENERATED — the dev entry is index.html, and `npm run build` copies dist/index.html to ./click-me.html. Never hand-edit the root click-me.html; edit index.html/src and rebuild.
- Weird data gets reported and never silently fixed. Don't merge or drop rows, and don't fill in blanks. Duplicates get flagged. Rows without a hiring manager get their own section so nothing disappears. Tool errors (failed file reads, page exceptions) must render as text on the page too — she has no devtools open.
- sample-data.csv is the main fixture and stays untouched. Any extra messy fixtures go in tests/fixtures/.
- Tests run on Vitest. Every rule and every messy case gets a test. Run `npm run test` before telling me something is done.
- Don't commit anything. I'll review and push manually.
