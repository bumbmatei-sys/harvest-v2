// Word (.docx) export of doc pages, written for Harvest with no third-party library: a .docx file is a zip of a few Office Open XML parts.
// The zip is built here with Node's own zlib (deflate and CRC-32), so no dependency is added. Covers what the editor stores: headings, paragraphs with
// bold, italic, underline, strike, inline code and links, bullet, numbered and check lists (nested), quotes, banners, code blocks, dividers, tables,
// toggles and columns (flattened), buttons as links and mentions as text. Pictures are not embedded (Docs pages hold none inline).
import { crc32, deflateRawSync } from "node:zlib";
import { docText, safeDocHref, type DocContent, type DocNode } from "../lib/docs";

const x = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  // XML 1.0 forbids most control characters; Word refuses a file that has them.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");
type Ctx = { links: string[]; lists: { id: number; ordered: boolean; start: number }[] };
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

function run(text: string, marks: DocNode["marks"] = [], style = ""): string {
  const props: string[] = [];
  if (style) props.push(`<w:rStyle w:val="${style}"/>`);
  for (const m of marks ?? []) {
    if (m.type === "bold") props.push("<w:b/>");
    else if (m.type === "italic") props.push("<w:i/>");
    else if (m.type === "underline") props.push('<w:u w:val="single"/>');
    else if (m.type === "strike") props.push("<w:strike/>");
    else if (m.type === "code") props.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
  }
  return `<w:r>${props.length ? `<w:rPr>${props.join("")}</w:rPr>` : ""}<w:t xml:space="preserve">${x(text)}</w:t></w:r>`;
}
function inline(nodes: readonly DocNode[] | undefined, ctx: Ctx): string {
  return (nodes ?? []).map((n) => {
    if (n.type === "hardBreak") return "<w:r><w:br/></w:r>";
    if (n.type === "mention") return run(`@${String(n.attrs?.label ?? "")}`);
    if (n.type !== "text") return "";
    const link = (n.marks ?? []).find((m) => m.type === "link"), href = link ? safeDocHref(link.attrs?.href) : null;
    if (!href) return run(n.text ?? "", n.marks);
    ctx.links.push(href);
    return `<w:hyperlink r:id="rLink${ctx.links.length}">${run(n.text ?? "", n.marks, "Hyperlink")}</w:hyperlink>`;
  }).join("");
}
function para(content: string, props: string[] = []): string { return `<w:p>${props.length ? `<w:pPr>${props.join("")}</w:pPr>` : ""}${content}</w:p>`; }
const align = (n: DocNode) => { const a = n.attrs?.textAlign; return a === "center" || a === "right" ? [`<w:jc w:val="${a}"/>`] : a === "justify" ? ['<w:jc w:val="both"/>'] : []; };

function blocks(nodes: readonly DocNode[] | undefined, ctx: Ctx, depth = 0, extra: string[] = []): string {
  return (nodes ?? []).map((n) => block(n, ctx, depth, extra)).join("");
}
function block(n: DocNode, ctx: Ctx, depth: number, extra: string[]): string {
  switch (n.type) {
    case "paragraph": return para(inline(n.content, ctx), [...extra, ...align(n)]);
    case "heading": { const level = Math.min(4, Math.max(1, Number(n.attrs?.level) || 1)); return para(inline(n.content, ctx), [`<w:pStyle w:val="Heading${level}"/>`, ...align(n)]); }
    case "bulletList": case "orderedList": case "taskList": {
      const ordered = n.type === "orderedList", list = { id: ctx.lists.length + 1, ordered, start: Number(n.attrs?.start) || 1 };
      if (n.type !== "taskList") ctx.lists.push(list);
      return (n.content ?? []).map((item) => {
        const [first, ...rest] = item.content ?? [];
        const box = n.type === "taskList" ? run(item.attrs?.checked === true ? "☑ " : "☐ ") : "";
        const numbering = n.type === "taskList" ? [`<w:ind w:left="${360 * (depth + 1)}"/>`] : ['<w:pStyle w:val="ListParagraph"/>', `<w:numPr><w:ilvl w:val="${Math.min(depth, 8)}"/><w:numId w:val="${list.id}"/></w:numPr>`];
        const head = first ? para(box + inline(first.content, ctx), numbering) : "";
        return head + rest.map((r) => block(r, ctx, depth + 1, [`<w:ind w:left="${360 * (depth + 1)}"/>`])).join("");
      }).join("");
    }
    case "blockquote": case "callout": return blocks(n.content, ctx, depth, ['<w:pStyle w:val="Quote"/>']);
    case "codeBlock": return docText(n).split("\n").map((line) => para(run(line, [], "CodeChar"), ['<w:pStyle w:val="Code"/>'])).join("");
    case "horizontalRule": return para("", ['<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr>']);
    case "button": { const href = safeDocHref(n.attrs?.href); if (!href) return ""; ctx.links.push(href); return para(`<w:hyperlink r:id="rLink${ctx.links.length}">${run(String(n.attrs?.label ?? href), [], "Hyperlink")}</w:hyperlink>`); }
    case "table": {
      const rows = n.content ?? [], width = Math.max(1, ...rows.map((r) => (r.content ?? []).length));
      const grid = `<w:tblGrid>${Array.from({ length: width }, () => `<w:gridCol w:w="${Math.floor(9000 / width)}"/>`).join("")}</w:tblGrid>`;
      const body = rows.map((r) => `<w:tr>${Array.from({ length: width }, (_, i) => { const cell = (r.content ?? [])[i]; const inner = cell ? blocks(cell.content, ctx, 0) : ""; return `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(9000 / width)}" w:type="dxa"/></w:tcPr>${inner || para("")}</w:tc>`; }).join("")}</w:tr>`).join("");
      return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr>${grid}${body}</w:tbl>${para("")}`;
    }
    case "details": return (n.content ?? []).map((c) => c.type === "detailsSummary" ? para(inline((c.content ?? []).map((t) => ({ ...t, marks: [...(t.marks ?? []), { type: "bold" }] })), ctx), extra) : block(c, ctx, depth, extra)).join("");
    case "detailsContent": case "columns": case "column": return blocks(n.content, ctx, depth, extra);
    default: return "";
  }
}

const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
${[[1, 36], [2, 30], [3, 26], [4, 24]].map(([l, s]) => `<w:style w:type="paragraph" w:styleId="Heading${l}"><w:name w:val="heading ${l}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${l - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${s}"/></w:rPr></w:style>`).join("")}
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="A0A0A0"/></w:pBdr></w:pPr><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/></w:pPr></w:style>
<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Code Char"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join("")}</w:tblBorders></w:tblPr></w:style>
</w:styles>`;
const level = (ordered: boolean, i: number) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${ordered ? (["decimal", "lowerLetter", "lowerRoman"] as const)[i % 3] : "bullet"}"/><w:lvlText w:val="${ordered ? `%${i + 1}.` : ["•", "◦", "▪"][i % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 * (i + 1) + 360}" w:hanging="360"/></w:pPr></w:lvl>`;
const numbering = (lists: Ctx["lists"]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering ${W}>${[false, true].map((o, a) => `<w:abstractNum w:abstractNumId="${a}"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => level(o, i)).join("")}</w:abstractNum>`).join("")}
${lists.map((l) => `<w:num w:numId="${l.id}"><w:abstractNumId w:val="${l.ordered ? 1 : 0}"/>${l.ordered ? `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="${Math.max(1, Math.floor(l.start))}"/></w:lvlOverride>` : ""}</w:num>`).join("")}</w:numbering>`;

/** The document XML parts for the given pages (each page's title as a heading, then its content). Pure, for tests. */
export function docxParts(pages: readonly { title: string; content: DocContent }[]): Record<string, string> {
  const ctx: Ctx = { links: [], lists: [] };
  const body = pages.map((p, i) => (p.title ? para(run(p.title), ['<w:pStyle w:val="Title"/>', ...(i > 0 ? ['<w:pageBreakBefore/>'] : [])]) : "") + blocks(p.content.content, ctx)).join("");
  const rels = [`<Relationship Id="rStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
    `<Relationship Id="rNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>`,
    ...ctx.links.map((href, i) => `<Relationship Id="rLink${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(href)}" TargetMode="External"/>`)];
  return {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rDoc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`,
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W}><w:body>${body || para("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    "word/styles.xml": styles,
    "word/numbering.xml": numbering(ctx.lists),
  };
}

/** A zip archive (deflate) of the given text files. */
export function zip(entries: Record<string, string>): Buffer {
  const local: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const data = Buffer.from(text, "utf8"), packed = deflateRawSync(data), fileName = Buffer.from(name, "utf8"), crc = crc32(data);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8); head.writeUInt32LE(0, 10);
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(fileName.length, 26); head.writeUInt16LE(0, 28);
    local.push(head, fileName, packed);
    const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(0x0800, 8); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(0, 12);
    dir.writeUInt32LE(crc, 16); dir.writeUInt32LE(packed.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(fileName.length, 28); dir.writeUInt32LE(offset, 42);
    central.push(dir, fileName);
    offset += head.length + fileName.length + packed.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}
export const docxFile = (pages: readonly { title: string; content: DocContent }[]) => zip(docxParts(pages));
export const docxMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
