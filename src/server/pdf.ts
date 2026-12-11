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

// WinAnsi covers Latin-1. Retain base Latin letters when the standard font lacks an accent.
function printablePdfText(value: string) {
  return value.normalize("NFC").replace(/[^\x20-\x7e\xa0-\xff]/gu, (character) => {
    const base = character.normalize("NFD").replace(/\p{Mark}/gu, "");
    return /^[A-Za-z]$/.test(base) ? base : "?";
  }).replace(/([\\()])/g, "\\$1");
}

// A4, with fixed-width lines so wrapping and pagination are independent of the caller's text.
export function printableTextPdf(lines: string[]) {
  const width = 595, height = 842, margin = 44, leading = 15, columns = 76;
  const perPage = Math.floor((height - 2 * margin) / leading);
  const wrapped = lines.flatMap((line) => line.split(/\r?\n/).flatMap((paragraph) => {
    const words = paragraph.split(/\s+/).flatMap((word) => word.match(new RegExp(`.{1,${columns}}`, "gu")) ?? [""]);
    const output: string[] = [];
    let current = "";
    for (const word of words) {
      if (!current || current.length + word.length + 1 <= columns) current += (current ? " " : "") + word;
      else {
        if (current) output.push(current);
        current = word;
      }
    }
    output.push(current);
    return output;
  }));
  const pages = Array.from({ length: Math.max(1, Math.ceil(wrapped.length / perPage)) }, (_, i) => wrapped.slice(i * perPage, (i + 1) * perPage));
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
  ];
  for (const page of pages) {
    const content = `BT /F1 11 Tf ${leading} TL ${margin} ${height - margin} Td\n${page.map((line) => `(${printablePdfText(line)}) Tj T*`).join("\n")}\nET`;
    const contentObject = objects.length + 2;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObject} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`);
  }
  return writePdf(objects);
}
