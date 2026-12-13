export interface CsvRecord {
  /** 1-based physical line the record starts on. */
  line: number;
  cells: string[];
  /**
   * Parse anomalies found in this record. The parser is lenient — it never
   * drops or "fixes" data — but it never stays quiet either.
   */
  issues: string[];
}

const BOM = "\uFEFF";

/**
 * Hand-rolled RFC-4180-ish CSV parser. Pure: text in, records out — no DOM,
 * no dependencies. Handles quoted fields, escaped quotes, commas and
 * newlines inside quotes, CRLF / LF / lone-CR endings, genuinely blank
 * lines, and a leading UTF-8 BOM (Excel exports start with one).
 *
 * Lenient on malformed quoting: the data is kept and the anomaly is flagged
 * on the record, because a weekly export must never crash and never lose
 * rows quietly.
 */
export function parseCsv(raw: string): CsvRecord[] {
  const text = raw.startsWith(BOM) ? raw.slice(1) : raw;
  const n = text.length;
  const records: CsvRecord[] = [];
  let i = 0;
  let line = 1;

  // Consumes one line terminator (\r\n, \n, or \r) at i; bumps the line counter.
  const eatTerminator = (): boolean => {
    if (text[i] === "\r") {
      i += text[i + 1] === "\n" ? 2 : 1;
      line += 1;
      return true;
    }
    if (text[i] === "\n") {
      i += 1;
      line += 1;
      return true;
    }
    return false;
  };

  while (i < n) {
    // Genuinely blank lines (zero characters between terminators) separate
    // records; skip them. Whitespace-only lines are kept — a lone space is
    // data until proven otherwise, and downstream flags ragged rows.
    if (eatTerminator()) continue;

    const startLine = line;
    const cells: string[] = [];
    const issues: string[] = [];
    let cell = "";

    for (;;) {
      if (text[i] === '"') {
        // Quoted field: "" is an escaped quote; line breaks in here are data.
        i += 1;
        let closed = false;
        while (i < n) {
          const ch = text[i];
          if (ch === '"') {
            if (text[i + 1] === '"') {
              cell += '"';
              i += 2;
              continue;
            }
            i += 1;
            closed = true;
            break;
          }
          if (ch === "\r") {
            if (text[i + 1] === "\n") {
              cell += "\r\n";
              i += 2;
            } else {
              cell += "\r";
              i += 1;
            }
            line += 1;
            continue;
          }
          if (ch === "\n") {
            cell += "\n";
            i += 1;
            line += 1;
            continue;
          }
          cell += ch;
          i += 1;
        }
        if (!closed) {
          issues.push("unclosed quote");
        } else {
          // Lenient: anything between the closing quote and the next
          // delimiter is glued onto the field — and flagged.
          const beforeJunk = i;
          while (i < n && text[i] !== "," && text[i] !== "\r" && text[i] !== "\n") {
            cell += text[i];
            i += 1;
          }
          if (i > beforeJunk) issues.push("text after closing quote");
        }
        cells.push(cell);
        cell = "";
      } else {
        // Unquoted field: runs to the next comma, line break, or EOF.
        while (i < n && text[i] !== "," && text[i] !== "\r" && text[i] !== "\n") {
          cell += text[i];
          i += 1;
        }
        cells.push(cell);
        cell = "";
      }

      if (text[i] === ",") {
        i += 1;
        continue;
      }
      if (eatTerminator()) break;
      break; // EOF ends the record
    }

    records.push({ line: startLine, cells, issues });
  }

  return records;
}
