import { placeholderLine } from "./placeholder";
import { formatError } from "./errors";

function showPageError(message: string): void {
  const output = document.getElementById("output");
  if (!output) return;
  const p = document.createElement("p");
  p.classList.add("error");
  p.textContent = message;
  output.appendChild(p);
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

const fileInput = document.getElementById("file-input") as HTMLInputElement;
const dropZone = document.getElementById("drop-zone") as HTMLDivElement;
const output = document.getElementById("output") as HTMLDivElement;

async function handleFile(file: File): Promise<void> {
  try {
    const text = await file.text();
    const line = placeholderLine(file.name, text.length);
    const p = document.createElement("p");
    p.textContent = line;
    output.appendChild(p);
  } catch (err) {
    showPageError(`Failed to read ${file.name}: ${formatError(err)}`);
  }
}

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
