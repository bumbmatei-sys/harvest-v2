import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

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

interface TtfTable {
  offset: number;
  length: number;
}

interface CmapFormat4 {
  segCount: number;
  endCodesOffset: number;
  startCodesOffset: number;
  idDeltasOffset: number;
  idRangeOffsetsOffset: number;
}

interface CmapFormat12 {
  groupsOffset: number;
  numGroups: number;
}

interface ParsedTrueTypeFont {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight: number;
  italicAngle: number;
  flags: number;
  bbox: [number, number, number, number];
  defaultWidth1000: number;
  unicodeToGid(codePoint: number): number;
  gidToWidth1000(gid: number): number;
}

interface LoadedUnicodeFont {
  parsed: ParsedTrueTypeFont;
  rawLength: number;
  compressed: Buffer;
}

function readTag(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  );
}

function requireTable(tables: Map<string, TtfTable>, name: string): TtfTable {
  const table = tables.get(name);
  if (!table) {
    throw new Error("TTF_MISSING_TABLE");
  }
  return table;
}

function parseCmapFormat4(view: DataView, subtableOffset: number): CmapFormat4 {
  const segCountX2 = view.getUint16(subtableOffset + 6, false);
  const segCount = segCountX2 / 2;
  const endCodesOffset = subtableOffset + 14;
  const startCodesOffset = endCodesOffset + segCountX2 + 2; // skip reservedPad
  const idDeltasOffset = startCodesOffset + segCountX2;
  const idRangeOffsetsOffset = idDeltasOffset + segCountX2;
  return { segCount, endCodesOffset, startCodesOffset, idDeltasOffset, idRangeOffsetsOffset };
}

function lookupFormat4(view: DataView, cmap: CmapFormat4, codePoint: number): number {
  if (codePoint < 0 || codePoint > 0xffff) return 0;
  let lo = 0;
  let hi = cmap.segCount - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const endCode = view.getUint16(cmap.endCodesOffset + mid * 2, false);
    if (codePoint > endCode) {
      lo = mid + 1;
      continue;
    }
    const startCode = view.getUint16(cmap.startCodesOffset + mid * 2, false);
    if (codePoint < startCode) {
      hi = mid - 1;
      continue;
    }
    if (startCode === 0xffff && endCode === 0xffff) return 0;
    const idDelta = view.getInt16(cmap.idDeltasOffset + mid * 2, false);
    const idRangeEntryOffset = cmap.idRangeOffsetsOffset + mid * 2;
    const idRangeOffset = view.getUint16(idRangeEntryOffset, false);
    if (idRangeOffset === 0) {
      return (codePoint + idDelta) & 0xffff;
    }
    const glyphIndexOffset = idRangeEntryOffset + idRangeOffset + (codePoint - startCode) * 2;
    if (glyphIndexOffset + 2 > view.byteLength) return 0;
    const rawGid = view.getUint16(glyphIndexOffset, false);
    return rawGid === 0 ? 0 : (rawGid + idDelta) & 0xffff;
  }
  return 0;
}

function parseCmapFormat12(view: DataView, subtableOffset: number): CmapFormat12 {
  const numGroups = view.getUint32(subtableOffset + 12, false);
  return { groupsOffset: subtableOffset + 16, numGroups };
}

function lookupFormat12(view: DataView, cmap: CmapFormat12, codePoint: number): number {
  let lo = 0;
  let hi = cmap.numGroups - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const groupOffset = cmap.groupsOffset + mid * 12;
    const startCharCode = view.getUint32(groupOffset, false);
    if (codePoint < startCharCode) {
      hi = mid - 1;
      continue;
    }
    const endCharCode = view.getUint32(groupOffset + 4, false);
    if (codePoint > endCharCode) {
      lo = mid + 1;
      continue;
    }
    const startGlyphId = view.getUint32(groupOffset + 8, false);
    return startGlyphId + (codePoint - startCharCode);
  }
  return 0;
}

function parseTrueTypeFont(bytes: Uint8Array): ParsedTrueTypeFont {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const numTables = view.getUint16(4, false);
  const tables = new Map<string, TtfTable>();
  for (let i = 0; i < numTables; i++) {
    const entryOffset = 12 + i * 16;
    const tag = readTag(bytes, entryOffset);
    const offset = view.getUint32(entryOffset + 8, false);
    const length = view.getUint32(entryOffset + 12, false);
    tables.set(tag, { offset, length });
  }

  const head = requireTable(tables, "head");
  const hhea = requireTable(tables, "hhea");
  const maxp = requireTable(tables, "maxp");
  const hmtx = requireTable(tables, "hmtx");
  const cmapTable = requireTable(tables, "cmap");

  const unitsPerEm = view.getUint16(head.offset + 18, false);
  if (unitsPerEm <= 0) {
    throw new Error("TTF_INVALID_UNITS_PER_EM");
  }
  const scale = (value: number) => Math.round((value * 1000) / unitsPerEm);

  const bbox: [number, number, number, number] = [
    scale(view.getInt16(head.offset + 36, false)),
    scale(view.getInt16(head.offset + 38, false)),
    scale(view.getInt16(head.offset + 40, false)),
    scale(view.getInt16(head.offset + 42, false)),
  ];

  const ascent = scale(view.getInt16(hhea.offset + 4, false));
  const descent = scale(view.getInt16(hhea.offset + 6, false));
  const numberOfHMetrics = view.getUint16(hhea.offset + 34, false);
  const numGlyphs = view.getUint16(maxp.offset + 4, false);

  const advanceWidths = new Uint16Array(numberOfHMetrics);
  for (let i = 0; i < numberOfHMetrics; i++) {
    advanceWidths[i] = view.getUint16(hmtx.offset + i * 4, false);
  }

  const post = tables.get("post");
  const italicAngle = post && post.length >= 8 ? view.getInt32(post.offset + 4, false) / 65536 : 0;
  const isFixedPitch = post && post.length >= 16 ? view.getUint32(post.offset + 12, false) !== 0 : false;
  const flags = (isFixedPitch ? 1 : 0) | 4; // Symbolic flag for Identity-H CID fonts.

  const os2 = tables.get("OS/2");
  const capHeight = os2 && os2.length >= 90 && view.getUint16(os2.offset, false) >= 2
    ? scale(view.getInt16(os2.offset + 88, false))
    : ascent;

  const numCmapSubtables = view.getUint16(cmapTable.offset + 2, false);
  let format4: CmapFormat4 | undefined;
  let format12: CmapFormat12 | undefined;
  let format4Priority = -1;
  let format12Priority = -1;

  for (let i = 0; i < numCmapSubtables; i++) {
    const recOffset = cmapTable.offset + 4 + i * 8;
    const platformId = view.getUint16(recOffset, false);
    const encodingId = view.getUint16(recOffset + 2, false);
    const subOffset = cmapTable.offset + view.getUint32(recOffset + 4, false);
    if (subOffset + 2 > view.byteLength) continue;
    const format = view.getUint16(subOffset, false);

    if (format === 12) {
      const priority = platformId === 3 && encodingId === 10 ? 3 : platformId === 0 && encodingId === 4 ? 2 : 1;
      if (priority > format12Priority) {
        format12 = parseCmapFormat12(view, subOffset);
        format12Priority = priority;
      }
    } else if (format === 4) {
      const priority = platformId === 3 && encodingId === 1 ? 3 : platformId === 0 ? 2 : 1;
      if (priority > format4Priority) {
        format4 = parseCmapFormat4(view, subOffset);
        format4Priority = priority;
      }
    }
  }

  if (!format4 && !format12) {
    throw new Error("TTF_MISSING_CMAP");
  }

  const gidToWidth1000 = (gid: number): number => {
    if (numberOfHMetrics === 0) return 0;
    const index = gid < numberOfHMetrics ? gid : numberOfHMetrics - 1;
    return scale(advanceWidths[index] ?? 0);
  };

  const unicodeToGid = (codePoint: number): number => {
    let gid = 0;
    if (format12) {
      gid = lookupFormat12(view, format12, codePoint);
    }
    if (gid === 0 && format4 && codePoint <= 0xffff) {
      gid = lookupFormat4(view, format4, codePoint);
    }
    return gid >= 0 && gid < numGlyphs ? gid : 0;
  };

  return {
    unitsPerEm,
    ascent,
    descent,
    capHeight,
    italicAngle,
    flags,
    bbox,
    defaultWidth1000: gidToWidth1000(0),
    unicodeToGid,
    gidToWidth1000,
  };
}

let cachedFont: Promise<LoadedUnicodeFont> | undefined;

async function readUnicodeFontBytes(): Promise<Uint8Array> {
  // Evaluate each candidate lazily inside try/catch and avoid a static `new URL("./fonts/...", import.meta.url)`
  // literal, which webpack rewrites as an asset URL and causes `fileURLToPath` to throw before `process.cwd()` is tried.
  const candidates: Array<() => string> = [
    () => join(process.cwd(), "src/server/fonts/NotoSans-Regular.ttf"),
    () => join(dirname(fileURLToPath(import.meta.url)), "fonts/NotoSans-Regular.ttf"),
  ];
  let lastError: unknown;
  for (const resolvePath of candidates) {
    try {
      return new Uint8Array(await readFile(resolvePath()));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function loadUnicodeFont(): Promise<LoadedUnicodeFont> {
  if (!cachedFont) {
    cachedFont = readUnicodeFontBytes()
      .then((bytes) => ({
        parsed: parseTrueTypeFont(bytes),
        rawLength: bytes.byteLength,
        compressed: deflateSync(bytes),
      }))
      .catch((error) => {
        cachedFont = undefined;
        throw error;
      });
  }
  return cachedFont;
}

function sanitizeLine(value: string): string {
  return value.normalize("NFC").replace(/\t/g, "  ").replace(/[\x00-\x1f\x7f]/g, "");
}

function measureText(text: string, font: ParsedTrueTypeFont, fontSize: number): number {
  let width1000 = 0;
  for (const char of Array.from(text)) {
    const codePoint = char.codePointAt(0);
    if (codePoint === undefined) continue;
    const gid = font.unicodeToGid(codePoint);
    if (gid !== 0) {
      width1000 += font.gidToWidth1000(gid);
    }
  }
  return (width1000 * fontSize) / 1000;
}

function breakLongWord(word: string, font: ParsedTrueTypeFont, fontSize: number, maxWidth: number): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const char of Array.from(word)) {
    const candidate = current + char;
    if (current && measureText(candidate, font, fontSize) > maxWidth) {
      chunks.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function wrapParagraph(paragraph: string, font: ParsedTrueTypeFont, fontSize: number, maxWidth: number): string[] {
  const clean = sanitizeLine(paragraph);
  if (!clean.trim()) return [""];
  const words = clean.split(/\s+/).filter(Boolean);
  const output: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureText(candidate, font, fontSize) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) {
      output.push(current);
      current = "";
    }
    if (measureText(word, font, fontSize) <= maxWidth) {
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

function encodeLineAsHexCids(line: string, font: ParsedTrueTypeFont, usedGids: Map<number, number>): string {
  let hex = "";
  for (const char of Array.from(line)) {
    const codePoint = char.codePointAt(0);
    if (codePoint === undefined) continue;
    const gid = font.unicodeToGid(codePoint);
    if (gid === 0) continue; // Skip unsupported glyphs cleanly (e.g., emoji) without crashing.
    if (!usedGids.has(gid)) {
      usedGids.set(gid, codePoint);
    }
    hex += gid.toString(16).padStart(4, "0").toUpperCase();
  }
  return hex;
}

function buildWidthsArray(sortedGids: number[], font: ParsedTrueTypeFont): string {
  if (sortedGids.length === 0) return "";
  const parts: string[] = [];
  let runStart = sortedGids[0]!;
  let runWidths: number[] = [font.gidToWidth1000(runStart)];
  for (let i = 1; i < sortedGids.length; i++) {
    const gid = sortedGids[i]!;
    if (gid === runStart + runWidths.length) {
      runWidths.push(font.gidToWidth1000(gid));
    } else {
      parts.push(`${runStart} [${runWidths.join(" ")}]`);
      runStart = gid;
      runWidths = [font.gidToWidth1000(gid)];
    }
  }
  parts.push(`${runStart} [${runWidths.join(" ")}]`);
  return parts.join(" ");
}

function codePointToUtf16BeHex(codePoint: number): string {
  const str = String.fromCodePoint(codePoint);
  let hex = "";
  for (let i = 0; i < str.length; i++) {
    hex += str.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  }
  return hex;
}

function buildToUnicodeCmap(sortedEntries: Array<[number, number]>): string {
  const lines = [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<0000> <FFFF>",
    "endcodespacerange",
  ];
  for (let i = 0; i < sortedEntries.length; i += 100) {
    const chunk = sortedEntries.slice(i, i + 100);
    lines.push(`${chunk.length} beginbfchar`);
    for (const [gid, codePoint] of chunk) {
      lines.push(`<${gid.toString(16).padStart(4, "0").toUpperCase()}> <${codePointToUtf16BeHex(codePoint)}>`);
    }
    lines.push("endbfchar");
  }
  lines.push("endcmap", "CMapName currentdict /CMap defineresource pop", "end", "end");
  return `${lines.join("\n")}\n`;
}

function streamObject(dictEntries: string, data: Buffer): Buffer {
  const header = Buffer.from(`<< ${dictEntries} /Length ${data.byteLength} >>\nstream\n`, "latin1");
  const footer = Buffer.from("\nendstream", "latin1");
  return Buffer.concat([header, data, footer]);
}

function writePdfBinary(objects: Array<string | Buffer>): Buffer {
  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n", "latin1")];
  let offset = chunks[0]!.byteLength;
  const offsets: number[] = [];

  objects.forEach((object, index) => {
    offsets.push(offset);
    const objStart = Buffer.from(`${index + 1} 0 obj\n`, "latin1");
    const objBody = Buffer.isBuffer(object) ? object : Buffer.from(object, "latin1");
    const objEnd = Buffer.from("\nendobj\n", "latin1");
    chunks.push(objStart, objBody, objEnd);
    offset += objStart.byteLength + objBody.byteLength + objEnd.byteLength;
  });

  const xrefOffset = offset;
  const xref =
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((off) => `${String(off).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(chunks);
}

// A4 Unicode PDF using pure-TS Type0/CIDFontType2/Identity-H + ToUnicode CMap with bundled OFL 1.1 Noto Sans.
export async function printableTextPdf(lines: string[]): Promise<Buffer> {
  const width = 595.28;
  const height = 841.89;
  const margin = 48;
  const fontSize = 10.5;
  const leading = 15;
  const maxWidth = width - 2 * margin;
  const startY = height - margin - fontSize;

  const { parsed: font, rawLength, compressed: compressedFont } = await loadUnicodeFont();

  const wrapped = lines.flatMap((line) =>
    line.split(/\r?\n/).flatMap((paragraph) => wrapParagraph(paragraph, font, fontSize, maxWidth)),
  );
  const perPage = Math.max(1, Math.floor((height - 2 * margin) / leading));
  const pageCount = Math.max(1, Math.ceil(wrapped.length / perPage));

  const usedGids = new Map<number, number>();
  const pageContentBuffers: Buffer[] = [];

  for (let p = 0; p < pageCount; p++) {
    const slice = wrapped.slice(p * perPage, (p + 1) * perPage);
    const ops: string[] = [
      "q",
      "0.1 0.1 0.12 rg",
      "BT",
      `/F1 ${fontSize} Tf`,
      `${leading} TL`,
      `${margin} ${startY.toFixed(2)} Td`,
    ];
    for (let i = 0; i < slice.length; i++) {
      const hex = encodeLineAsHexCids(slice[i] ?? "", font, usedGids);
      if (hex) {
        ops.push(`<${hex}> Tj`);
      }
      if (i < slice.length - 1) {
        ops.push("T*");
      }
    }
    ops.push("ET", "Q");
    pageContentBuffers.push(deflateSync(Buffer.from(`${ops.join("\n")}\n`, "latin1")));
  }

  const sortedEntries = Array.from(usedGids.entries()).sort(([a], [b]) => a - b);
  const sortedGids = sortedEntries.map(([gid]) => gid);
  const widthsArray = buildWidthsArray(sortedGids, font);
  const toUnicodeBytes = deflateSync(Buffer.from(buildToUnicodeCmap(sortedEntries), "latin1"));

  // Fixed object numbers: 1 Catalog, 2 Pages, 3 Type0 Font, 4 CIDFont, 5 FontDescriptor, 6 ToUnicode, 7 FontFile2
  const pageRefs: string[] = [];
  const objects: Array<string | Buffer> = new Array(7);

  for (let p = 0; p < pageCount; p++) {
    const pageObjNum = 8 + p * 2;
    const contentObjNum = pageObjNum + 1;
    pageRefs.push(`${pageObjNum} 0 R`);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjNum} 0 R >>`,
    );
    objects.push(streamObject("/Filter /FlateDecode", pageContentBuffers[p]!));
  }

  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pageCount} >>`;
  objects[2] = "<< /Type /Font /Subtype /Type0 /BaseFont /NotoSans-Regular /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 6 0 R >>";
  objects[3] =
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /NotoSans-Regular ` +
    `/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
    `/FontDescriptor 5 0 R /CIDToGIDMap /Identity /DW ${font.defaultWidth1000}` +
    `${widthsArray ? ` /W [${widthsArray}]` : ""} >>`;
  objects[4] =
    `<< /Type /FontDescriptor /FontName /NotoSans-Regular /Flags ${font.flags} ` +
    `/FontBBox [${font.bbox.join(" ")}] /ItalicAngle ${font.italicAngle} ` +
    `/Ascent ${font.ascent} /Descent ${font.descent} /CapHeight ${font.capHeight} ` +
    `/StemV 80 /FontFile2 7 0 R >>`;
  objects[5] = streamObject("/Filter /FlateDecode", toUnicodeBytes);
  objects[6] = streamObject(`/Filter /FlateDecode /Length1 ${rawLength}`, compressedFont);

  return writePdfBinary(objects);
}
