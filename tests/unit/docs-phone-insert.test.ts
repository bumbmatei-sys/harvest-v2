import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { phoneInsertGroups, slashItem } from "../../src/components/docs/editor/slash-items";
import { docxParts } from "../../src/server/docs-docx";

const messages = JSON.parse(readFileSync(new URL("../../messages/en.json", import.meta.url), "utf8"));

describe("phone insert list", () => {
  it("uses only real slash items, so + and / share one list", () => {
    for (const group of phoneInsertGroups) for (const entry of group.entries) if ("slash" in entry) expect(slashItem(entry.slash), entry.slash).toBeDefined();
  });
  it("has a label for every group and media kind", () => {
    for (const group of phoneInsertGroups) {
      expect(messages.Docs.insertMenu.groups[group.id], group.id).toBeTypeOf("string");
      for (const entry of group.entries) if ("media" in entry) expect(messages.Docs.insertMenu.media[entry.media], entry.media).toBeTypeOf("string");
    }
  });
});

describe("Word export", () => {
  it("writes headings, lists and escaped text as OOXML", () => {
    const parts = docxParts([{ title: "Notes & <plans>", content: { type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Sunday" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Welcome" }] }] }] },
    ] } }]);
    const body = parts["word/document.xml"];
    expect(body).toContain("Notes &amp; &lt;plans&gt;");
    expect(body).toContain('w:val="Heading2"');
    expect(body).toContain("<w:numPr>");
    expect(parts["[Content_Types].xml"]).toContain("wordprocessingml.document.main+xml");
  });
});
