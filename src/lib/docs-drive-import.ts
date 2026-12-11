// Docs import from a connected drive: which provider files can be imported, and how one provider export becomes a Harvest doc. Pure (no database, no provider);
// the server route (src/server/docs-drive-import.ts) calls it with the export it was handed and keeps nothing else from the provider.
import { parseCsvRecords } from "./csv";
import { DocContentError, docLimits, sanitizeDocContent, type DocContent } from "./docs";
import { htmlToBlocks, importLimits } from "./docs-convert";

/** Provider file types offered for import. Google files are exported by the provider; Word, Excel and OpenDocument files are converted the same way. */
export const driveMime = {
  googleDoc: "application/vnd.google-apps.document",
  googleSheet: "application/vnd.google-apps.spreadsheet",
  word: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  excel: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;
const documents = new Set<string>([driveMime.googleDoc, driveMime.word, "application/msword", "application/vnd.oasis.opendocument.text", "application/rtf", "text/html"]);
const spreadsheets = new Set<string>([driveMime.googleSheet, driveMime.excel, "application/vnd.ms-excel", "application/vnd.oasis.opendocument.spreadsheet", "text/csv"]);

export type DriveImportKind = "document" | "spreadsheet";
export function importableKind(mimeType: string | null | undefined): DriveImportKind | null {
  const mime = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  return documents.has(mime) ? "document" : spreadsheets.has(mime) ? "spreadsheet" : null;
}

/** 5 MB of export text; a spreadsheet keeps its first 200 rows and 20 columns (the editor's table limits). */
export const driveImportLimits = { exportBytes: 5 * 1024 * 1024, rows: 200, columns: 20 } as const;
export class DriveImportError extends Error { constructor(public readonly reason: "TOO_LARGE" | "INVALID") { super(`DRIVE_IMPORT_${reason}`); } }

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A CSV export as an HTML table: the first row is the header row. */
export function csvToHtml(text: string): string {
  const records = parseCsvRecords(text.replace(/^﻿/, ""), ",");
  if (records === "unterminated_quote") throw new DriveImportError("INVALID");
  const rows = records.filter((row) => row.some((cell) => cell.trim())).slice(0, driveImportLimits.rows);
  if (!rows.length) return "<p></p>";
  const line = (row: string[], tag: "th" | "td") => `<tr>${row.slice(0, driveImportLimits.columns).map((cell) => `<${tag}>${esc(cell)}</${tag}>`).join("")}</tr>`;
  return `<table>${rows.map((row, i) => line(row, i === 0 ? "th" : "td")).join("")}</table>`;
}

const opener = /<(head|style|script)\b|<!--/iy;
/**
 * Drops what never reaches a doc (head, styles, scripts, comments, class and id attributes) so a provider's verbose export fits the import limit. Linear on any
 * input: each opener is matched in place (sticky), its closer is searched once from there, and an opener without a closer drops the rest of the input.
 */
export function slimHtml(html: string): string {
  const out: string[] = [];
  let from = 0, at = html.indexOf("<");
  while (at !== -1) {
    opener.lastIndex = at;
    const found = opener.exec(html);
    if (!found) { at = html.indexOf("<", at + 1); continue; }
    out.push(html.slice(from, at));
    let end: number;
    if (found[1]) {
      const closer = new RegExp(`</${found[1]}\\s*>`, "gi");
      closer.lastIndex = at + found[0].length;
      const close = closer.exec(html);
      end = close ? close.index + close[0].length : html.length;
    } else {
      const close = html.indexOf("-->", at + 4);
      end = close === -1 ? html.length : close + 3;
    }
    from = end;
    at = html.indexOf("<", end);
  }
  out.push(html.slice(from));
  // Bounded attribute values keep this pass linear too; a longer value is simply left for the importer, which ignores attributes.
  return out.join("").replace(/\s(?:class|id)=(?:"[^"]{0,1000}"|'[^']{0,1000}')/gi, "");
}

export const importTitle = (name: string) => name.trim().replace(/\.(?:docx?|xlsx?|odt|ods|rtf|html?|csv)$/i, "").trim().slice(0, docLimits.title);

/** One provider export as the content of a new doc: documents through the HTML importer, spreadsheets as one table; the result always goes through the sanitiser. */
export function exportToDoc(exported: { name: string; format: "html" | "csv"; text: string }): { title: string; content: DocContent } {
  if (new TextEncoder().encode(exported.text).length > driveImportLimits.exportBytes) throw new DriveImportError("TOO_LARGE");
  const html = exported.format === "csv" ? csvToHtml(exported.text) : slimHtml(exported.text);
  if (html.length > importLimits.chars) throw new DriveImportError("TOO_LARGE");
  try {
    return { title: importTitle(exported.name), content: sanitizeDocContent({ type: "doc", content: htmlToBlocks(html) }) };
  } catch (error) {
    if (error instanceof DocContentError) throw new DriveImportError(error.reason === "SIZE" ? "TOO_LARGE" : "INVALID");
    throw error;
  }
}
