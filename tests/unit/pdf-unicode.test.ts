import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { pdfText, printableTextPdf, writePdf } from "../../src/server/pdf";
import { givingPdf } from "../../src/server/giving-receipt-download";

async function extractPdfText(pdfBytes: Uint8Array): Promise<{ text: string; numPages: number }> {
  const loadingTask = getDocument({ data: pdfBytes.slice(), verbosity: 0 });
  const doc = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(""));
    }
    return { text: pages.join("\n"), numPages: doc.numPages };
  } finally {
    await loadingTask.destroy();
  }
}

describe("Unicode PDF receipts and statements", () => {
  it("preserves Romanian, French/German, Cyrillic, and Greek text without stripping diacritics or inserting '?'", async () => {
    const samples = [
      "Ștefan Bălan — Țara Făgărașului",
      "ăâîșțĂÂÎȘȚ",
      "Joséphine Müller",
      "Иван Петров",
      "Μαρία Παπαδοπούλου",
    ];

    const pdf = await printableTextPdf(samples);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");

    // Verify FlateDecode compression keeps the generated receipt compact (well under the full 431 KB TTF).
    expect(pdf.byteLength).toBeGreaterThan(2_000);
    expect(pdf.byteLength).toBeLessThan(350_000);

    const { text, numPages } = await extractPdfText(new Uint8Array(pdf));
    expect(numPages).toBe(1);
    expect(text).not.toContain("?");
    for (const sample of samples) {
      expect(text).toContain(sample);
    }
  });

  it("wraps long Unicode lines and overflows across multiple A4 pages", async () => {
    const lines = Array.from({ length: 70 }, (_, i) => `Rând ${i + 1}: Donație pentru Țara Făgărașului — Ștefan Bălan și Иван Петров`);
    const pdf = await printableTextPdf(lines);
    const { text, numPages } = await extractPdfText(new Uint8Array(pdf));

    expect(numPages).toBeGreaterThan(1);
    expect(text).not.toContain("?");
    expect(text).toContain("Rând 1:");
    expect(text).toContain("Rând 70:");
    expect(text).toContain("Țara Făgărașului");
  });

  it("keeps givingPdf returning a valid downloadable Unicode PDF response", async () => {
    const response = await givingPdf({
      ministry: {
        name: "Biserica Țara Făgărașului",
        address: {
          address1: "Strada Ștefan cel Mare 10",
          address2: null,
          city: "Brașov",
          region: null,
          postalCode: "500001",
          country: "România",
        },
      },
      number: "2026-0001",
      donorName: "Ștefan Bălan",
      gift: {
        id: "gift-1",
        kind: "gift",
        date: "2026-12-28",
        currency: "RON",
        amountCents: "15000",
        fundName: "Ajutorare — Μαρία Παπαδοπούλου",
        reversed: false,
        methodLabel: "Transfer bancar",
        reference: "REF-123",
      },
      message: "Mulțumim, Joséphine Müller & Иван Петров!",
      footer: "Document oficial.",
    } as Parameters<typeof givingPdf>[0]);

    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    const bytes = new Uint8Array(await response.arrayBuffer());
    const { text } = await extractPdfText(bytes);
    expect(text).not.toContain("?");
    expect(text).toContain("Biserica Țara Făgărașului");
    expect(text).toContain("Ștefan Bălan");
    expect(text).toContain("Brașov");
    expect(text).toContain("România");
    expect(text).toContain("Joséphine Müller");
    expect(text).toContain("Иван Петров");
    expect(text).toContain("Μαρία Παπαδοπούλου");
  });

  it("keeps ASCII pdfText and writePdf working for connect-qr.ts", () => {
    expect(pdfText("Hello (world)\\test")).toBe("Hello \\(world\\)\\\\test");
    const raw = writePdf(["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [] /Count 0 >>"]);
    expect(raw.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(raw.toString("latin1")).toContain("%%EOF");
  });

  it("handles emoji, unsupported scripts, control characters, and empty lines without throwing", async () => {
    const pdf = await printableTextPdf([
      "Hello\t🎉\x00world\x07!",
      "CJK: 漢字 / Arabic: مرحبا / Safe: Ștefan",
      "",
    ]);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const { text, numPages } = await extractPdfText(new Uint8Array(pdf));
    expect(numPages).toBe(1);
    expect(text).toContain("Hello");
    expect(text).toContain("world!");
    expect(text).toContain("Ștefan");

    const emptyPdf = await printableTextPdf([]);
    const emptyResult = await extractPdfText(new Uint8Array(emptyPdf));
    expect(emptyResult.numPages).toBe(1);
  });
});
