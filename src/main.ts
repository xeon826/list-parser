import { parseCsv } from "./csv";
import { placeholderLine } from "./placeholder";
import { formatError } from "./errors";
import {
  normalizeCsv,
  type CalendarDate,
  type NormalizationReport,
  type NormalizedRow,
} from "./normalize";
import { buildStuckReport, type ManagerSection, type StuckRow } from "./stuck";
import { collectQualityEntries, parseThresholdInput, type QualityEntry } from "./ui-data";

const ROW_CAP = 500;

interface LoadedData {
  fileName: string;
  charCount: number;
  rows: NormalizedRow[];
  report: NormalizationReport;
}

let loaded: LoadedData | null = null;
let shown = new Map<number, number>();
let openState = new Map<number, boolean>();

function showPageError(message: string): void {
  const output = document.getElementById("output");
  if (!output) return;
  const p = document.createElement("p");
  p.classList.add("error");
  p.textContent = message;
  output.prepend(p);
}

// Every failure must be visible on the page — the office manager has no console open.
window.onerror = (message, source, lineno, colno, error) => {
  const detail = error instanceof Error ? formatError(error) : String(message);
  const where = source ? ` (${source}:${lineno ?? "?"}:${colno ?? "?"})` : "";
  showPageError(`Page error: ${detail}${where}`);
};

window.addEventListener("unhandledrejection", (e) => {
  showPageError(`Unhandled rejection: ${formatError(e.reason)}`);
});

function today(): CalendarDate {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

async function handleFile(file: File): Promise<void> {
  try {
    const text = await file.text();
    ingest(text, file.name, text.length);
  } catch (err) {
    showPageError(`Failed to read ${file.name}: ${formatError(err)}`);
  }
}

function ingest(text: string, fileName: string, charCount: number): void {
  try {
    const records = parseCsv(text);
    const normalized = normalizeCsv(records);
    loaded = {
      fileName,
      charCount,
      rows: normalized.rows,
      report: normalized.report,
    };
    shown = new Map();
    openState = new Map();
    render();
  } catch (err) {
    showPageError(`Failed to process ${fileName}: ${formatError(err)}`);
  }
}

function render(): void {
  const output = document.getElementById("output") as HTMLDivElement;
  const quality = document.getElementById("quality-panel") as HTMLDivElement;
  const info = document.getElementById("file-info") as HTMLDivElement;
  output.textContent = "";
  quality.textContent = "";
  info.textContent = "";
  if (!loaded) return;

  const threshold = parseThresholdInput(thresholdInput.value);
  const report = buildStuckReport(loaded.rows, today(), threshold);
  const entries = collectQualityEntries(loaded.report, loaded.rows, report.duplicates);

  info.append(el("p", placeholderLine(loaded.fileName, loaded.charCount)));
  const counts = el(
    "p",
    `${loaded.rows.length} rows — ${report.stuckCount} stuck in ` +
      `${report.sections.length} manager section${report.sections.length === 1 ? "" : "s"} — ` +
      `${report.duplicates.length} duplicate group${report.duplicates.length === 1 ? "" : "s"}`,
  );
  counts.className = "file-counts";
  info.append(counts);

  quality.className = entries.length > 0 ? "has-issues" : "all-clear";
  if (entries.length > 0) {
    quality.append(buildQualityPanel(entries));
  } else {
    quality.append(el("p", "No data-quality issues found."));
  }

  if (report.sections.length === 0) {
    const emptyNote = el("p", "Nothing is stuck — nobody needs an email.");
    emptyNote.className = "empty-note";
    output.append(emptyNote);
  }
  report.sections.forEach((section, index) => {
    output.append(buildSection(section, index));
  });
}

function buildQualityPanel(entries: QualityEntry[]): HTMLDetailsElement {
  const details = document.createElement("details");
  details.className = "quality-card";
  details.open = true;
  const summary = document.createElement("summary");
  summary.textContent = `Data quality — ${entries.length} flagged item${entries.length === 1 ? "" : "s"}`;
  details.append(summary);

  const hint = el("p", "Check these before you email anyone.");
  hint.className = "quality-hint";
  details.append(hint);

  const visible = Math.min(entries.length, ROW_CAP);
  const list = document.createElement("ul");
  for (const entry of entries.slice(0, visible)) {
    list.append(qualityItem(entry));
  }
  details.append(list);

  if (entries.length > visible) {
    let shownCount = visible;
    const more = el("button", `Show more (${entries.length - visible} hidden)`);
    more.className = "show-more";
    more.addEventListener("click", () => {
      shownCount = Math.min(entries.length, shownCount + ROW_CAP);
      for (const entry of entries.slice(list.children.length, shownCount)) {
        list.append(qualityItem(entry));
      }
      if (shownCount >= entries.length) more.remove();
      else more.textContent = `Show more (${entries.length - shownCount} hidden)`;
    });
    details.append(more);
  }
  return details;
}

function qualityItem(entry: QualityEntry): HTMLLIElement {
  const li = document.createElement("li");
  li.textContent = entry.text;
  li.className = `quality-${entry.kind}`;
  return li;
}

function buildSection(section: ManagerSection, index: number): HTMLDetailsElement {
  const details = document.createElement("details");
  details.className = "manager-card";
  details.addEventListener("toggle", () => openState.set(index, details.open));
  details.open = openState.get(index) ?? false;

  const summary = document.createElement("summary");
  summary.className = "manager-summary";
  const label = section.hiringManager === "" ? "(no hiring manager)" : section.hiringManager;
  const labelSpan = el("span", `${label} — ${section.rows.length} stuck`);
  labelSpan.className = "manager-label";
  summary.append(labelSpan);
  const copyButton = el("button", "Copy email");
  copyButton.className = "copy-button";
  copyButton.addEventListener("click", (e) => {
    e.preventDefault(); // don't toggle the section
    copyEmail(copyButton, section.email);
  });
  summary.append(copyButton);
  details.append(summary);

  const total = section.rows.length;
  const visible = Math.min(total, shown.get(index) ?? ROW_CAP);
  const table = buildTable(section.rows.slice(0, visible));
  const tableWrap = document.createElement("div");
  tableWrap.className = "table-wrap";
  tableWrap.append(table);
  details.append(tableWrap);

  if (total > visible) {
    const more = el("button", `Show more (${total - visible} hidden)`);
    more.className = "show-more";
    more.addEventListener("click", () => {
      const next = Math.min(total, visible + ROW_CAP);
      shown.set(index, next);
      table.replaceWith(buildTable(section.rows.slice(0, next)));
      const newVisible = Math.min(total, next);
      if (newVisible >= total) more.remove();
      else more.textContent = `Show more (${total - newVisible} hidden)`;
    });
    details.append(more);
  }
  return details;
}

function buildTable(rows: StuckRow[]): HTMLTableElement {
  const table = document.createElement("table");
  const headRow = table.createTHead().insertRow();
  // Columns 0 (Line) and 5 (Stuck) are numeric — right-aligned via .num.
  const headings = ["Line", "Candidate", "Job", "Status", "Why", "Stuck", "Next", "Dup"];
  headings.forEach((heading, i) => {
    const th = el("th", heading);
    if (i === 0 || i === 5) th.className = "num";
    headRow.append(th);
  });
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    cell(tr, String(row.line), "num");
    cell(tr, row.candidateName === "" ? "(no name on file)" : row.candidateName);
    cell(tr, row.jobTitle === "" ? "(no job title)" : row.jobTitle);
    cell(tr, row.status ?? "(blank)");
    cell(tr, row.reasons.join("; "));
    cell(
      tr,
      row.daysStuck === null ? "unknown" : String(row.daysStuck),
      row.daysStuck === null ? "num unknown" : "num",
    );
    cell(tr, row.actions.join("; "));
    cell(tr, duplicateText(row));
  }
  return table;
}

function duplicateText(row: StuckRow): string {
  if (row.duplicateLines.length === 0) return "";
  const list = row.duplicateLines.join(", ");
  const plural = row.duplicateLines.length > 1 ? "s" : "";
  return `also line${plural} ${list}`;
}

function cell(tr: HTMLTableRowElement, text: string, className?: string): void {
  const td = tr.insertCell();
  td.textContent = text;
  if (className) td.className = className;
}

function copyEmail(button: HTMLButtonElement, text: string): void {
  const done = () => {
    const original = button.textContent;
    button.textContent = "Copied ✓";
    window.setTimeout(() => {
      button.textContent = original;
    }, 1500);
  };
  const fail = () => showPageError("Copy failed — please select the email text manually.");
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(done, () => {
      if (!fallbackCopy(text)) fail();
      else done();
    });
  } else if (!fallbackCopy(text)) {
    fail();
  } else {
    done();
  }
}

function fallbackCopy(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.left = "-9999px";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

const fileInput = document.getElementById("file-input") as HTMLInputElement;
const dropZone = document.getElementById("drop-zone") as HTMLDivElement;
const thresholdInput = document.getElementById("threshold") as HTMLInputElement;

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file) void handleFile(file);
});

dropZone.addEventListener("dragover", (e: DragEvent) => {
  e.preventDefault();
  dropZone.classList.add("active");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("active");
});

dropZone.addEventListener("drop", (e: DragEvent) => {
  e.preventDefault();
  dropZone.classList.remove("active");
  const file = e.dataTransfer?.files?.[0];
  if (file) void handleFile(file);
});

let renderTimer = 0;
thresholdInput.addEventListener("input", () => {
  window.clearTimeout(renderTimer);
  renderTimer = window.setTimeout(render, 150);
});

// Dev convenience only — statically dead in the built file, so the sample
// never ships. Guarded by grep in verification.
if (import.meta.env.DEV) {
  fetch("/sample-data.csv")
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((text) => ingest(text, "sample-data.csv", text.length))
    .catch((err) => showPageError(`sample load failed: ${formatError(err)}`));
}
