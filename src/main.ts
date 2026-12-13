import { placeholderLine } from "./placeholder";

const fileInput = document.getElementById("file-input") as HTMLInputElement;
const dropZone = document.getElementById("drop-zone") as HTMLDivElement;
const output = document.getElementById("output") as HTMLDivElement;

async function handleFile(file: File): Promise<void> {
  const text = await file.text();
  const line = placeholderLine(file.name, text.length);
  const p = document.createElement("p");
  p.textContent = line;
  output.appendChild(p);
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
