import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { pdfPageCount, sampleAllowance } from "../../src/server/catalog-sample";

const bytes = (text: string) => new Uint8Array(Buffer.from(text, "latin1"));

describe("the pages of a PDF, counted on the server", () => {
  it("reads the page tree's total, the largest where the tree has branches", () => {
    expect(pdfPageCount(bytes("%PDF-1.4\n1 0 obj\n<< /Type /Pages /Count 12 /Kids [] >>\nendobj\n2 0 obj\n<</Type/Pages/Count 5>>\nendobj\n3 0 obj\n<< /Type /Outlines /Count 90 >>\nendobj"))).toBe(12);
  });
  it("opens compressed object streams", () => {
    const objects = ["<< /Type /Catalog >>", "<< /Type /Pages /Count 9 >>"];
    const head = `1 0 2 ${objects[0].length} `, packed = deflateSync(Buffer.from(head + objects.join(""), "latin1")).toString("latin1");
    expect(pdfPageCount(bytes(`%PDF-1.7\n5 0 obj\n<< /Type /ObjStm /N 2 /First ${head.length} /Filter /FlateDecode /Length ${packed.length} >>\nstream\n${packed}\nendstream\nendobj`))).toBe(9);
  });
  it("says 0 for what it cannot read, so no pictures are allowed", () => {
    for (const text of ["not a pdf", "%PDF-1.4\n<< /Encrypt 2 0 R >>\n1 0 obj << /Type /Pages /Count 9 >> endobj"]) expect(pdfPageCount(bytes(text))).toBe(0);
  });
  it("allows at most three pictures and never more than a third of the file", () => {
    expect([1, 2, 3, 6, 8, 9, 40].map(sampleAllowance)).toEqual([0, 0, 1, 2, 2, 3, 3]);
  });
});
