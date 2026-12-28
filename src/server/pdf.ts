import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";

/** PDF strings: printable ASCII only (Type 1 standard fonts), with PDF escapes. */
export function pdfText(value: string) {
  return value.replace(/[^\x20-\x7e]/g, "?").replace(/([\\()])/g, "\\$1");
}

export function writePdf(objects: string[]) {
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(body, "latin1")); body += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

let cachedFontBytes: Promise<Uint8Array> | undefined;

async function readUnicodeFontBytes(): Promise<Uint8Array> {
  const candidates = [
    join(process.cwd(), "src/server/fonts/NotoSans-Regular.ttf"),
    fileURLToPath(new URL("./fonts/NotoSans-Regular.ttf", import.meta.url)),
  ];
  let lastError: unknown;
  for (const path of candidates) {
    try {
      return new Uint8Array(await readFile(path));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function loadUnicodeFontBytes(): Promise<Uint8Array> {
  if (!cachedFontBytes) {
    cachedFontBytes = readUnicodeFontBytes().catch((error) => {
      cachedFontBytes = undefined;
      throw error;
    });
  }
  return cachedFontBytes;
}

function sanitizeLine(value: string): string {
  return value.normalize("NFC").replace(/\t/g, "  ").replace(/[\x00-\x1f\x7f]/g, "");
}

function breakLongWord(word: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const char of Array.from(word)) {
    const candidate = current + char;
    if (current && font.widthOfTextAtSize(candidate, fontSize) > maxWidth) {
      chunks.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function wrapParagraph(paragraph: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const clean = sanitizeLine(paragraph);
  if (!clean.trim()) return [""];
  const words = clean.split(/\s+/).filter(Boolean);
  const output: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) {
      output.push(current);
      current = "";
    }
    if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
      current = word;
    } else {
      const broken = breakLongWord(word, font, fontSize, maxWidth);
      output.push(...broken.slice(0, -1));
      current = broken[broken.length - 1] ?? "";
    }
  }
  output.push(current);
  return output;
}

// A4 Unicode PDF using bundled OFL 1.1 Noto Sans with font subsetting, measured wrapping, and multi-page pagination.
export async function printableTextPdf(lines: string[]): Promise<Buffer> {
  const width = 595.28;
  const height = 841.89;
  const margin = 48;
  const fontSize = 10.5;
  const leading = 15;
  const maxWidth = width - 2 * margin;
  const textColor = rgb(0.1, 0.1, 0.12);

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const font = await pdfDoc.embedFont(await loadUnicodeFontBytes(), { subset: true });

  const wrapped = lines.flatMap((line) => line.split(/\r?\n/).flatMap((paragraph) => wrapParagraph(paragraph, font, fontSize, maxWidth)));
  const perPage = Math.max(1, Math.floor((height - 2 * margin) / leading));
  const pageCount = Math.max(1, Math.ceil(wrapped.length / perPage));

  for (let p = 0; p < pageCount; p++) {
    const page = pdfDoc.addPage([width, height]);
    const slice = wrapped.slice(p * perPage, (p + 1) * perPage);
    let y = height - margin - fontSize;
    for (const line of slice) {
      if (line) {
        page.drawText(line, { x: margin, y, size: fontSize, font, color: textColor });
      }
      y -= leading;
    }
  }

  return Buffer.from(await pdfDoc.save());
}

