import { describe, expect, it } from "vitest";
import { docToNote, noteSnippet, noteToDoc } from "@/lib/note-markdown";
import type { DocNode } from "@/lib/docs";

const text = (value: string) => ({ type: "text", text: value });
const paragraph = (value: string) => ({ type: "paragraph", content: [text(value)] });
const read = (node: DocNode): string => node.text ?? (node.type === "hardBreak" ? "\n" : (node.content ?? []).map(read).join(""));
/** What the editor holds after opening `body` and adding a new line at the end. */
const edited = (body: string) => docToNote({ type: "doc", content: [...noteToDoc(body).content!, paragraph("Added")] }, body);

// Notes written elsewhere as plain text.
const quick = [
  "* milk\n* eggs", "- call Sam\n- pray", "-- signed, me", "# 1 priority", "a * b * c", "snake_case_name and __init__", "2 * 3 = 6 #tag",
  "Line one\nLine two\n\n\n\nAfter a gap", "<name> said <hello>", "![photo](https://example.test/a.png)", "[a]: https://example.test/x", "```js\nconst a = 1;\n```",
  "Price (approx) is ~5! | maybe", "1984. A year", "> not sure\nstill here", "    indented line", "Hello\n---\nworld", "<!-- private -->",
];

describe("personal note Markdown", () => {
  it.each(quick)("never changes or loses what was typed: %j", (body) => {
    expect(docToNote(noteToDoc(body), body)).toBe(body);
    expect(edited(body).startsWith(body)).toBe(true);
    expect(edited(body)).toContain("Added");
  });
  it("shows raw HTML, pictures and definitions as the text they are", () => {
    for (const body of ["<name> said <hello>", "![photo](https://example.test/a.png)", "[a]: https://example.test/x"]) expect(noteToDoc(body).content!.map(read).join("")).toBe(body);
  });
  it("writes typed symbols back without backslashes, escaping only what would turn into something else", () => {
    for (const value of ["a < b (really)! #tag *", "snake_case and 2 * 3"]) expect(docToNote({ type: "doc", content: [paragraph(value)] })).toBe(value);
    for (const value of ["- not a list", "# not a heading", "1. not numbered", "> not a quote", "**not bold**"]) {
      const saved = docToNote({ type: "doc", content: [paragraph(value)] });
      expect(noteToDoc(saved).content!.map((node) => node.type)).toEqual(["paragraph"]);
      expect(noteToDoc(saved).content!.map(read).join("")).toBe(value);
    }
  });
  it("round-trips the formatting the note editor offers", () => {
    const body = "# Title\n\n## Part\n\nSome **bold**, *italic*, ~~struck~~, `code` and <u>under</u> words.\n\n- one\n- two\n\n1. first\n2. second\n\n- [x] done\n- [ ] open\n\n> A quote\n\n[Harvest](https://example.test/a)\n\n---";
    const rebuilt = docToNote(noteToDoc(body));
    expect(docToNote(noteToDoc(rebuilt))).toBe(rebuilt);
    for (const part of ["# Title", "## Part", "**bold**", "*italic*", "~~struck~~", "`code`", "<u>under</u>", "- one", "1. first", "- [x] done", "- [ ] open", "> A quote", "[Harvest](https://example.test/a)", "---"]) expect(rebuilt).toContain(part);
  });
  it("keeps a bulleted list and the checklist after it apart", () => {
    const doc = { type: "doc" as const, content: [{ type: "bulletList", content: [{ type: "listItem", content: [paragraph("first")] }] }, { type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [paragraph("pray")] }] }] };
    expect(noteToDoc(docToNote(doc)).content!.map((node) => node.type)).toEqual(["bulletList", "taskList"]);
    expect(noteSnippet(docToNote(doc))).toBe("first pray");
  });
  it("is empty for an empty note, and gives a list line without marks", () => {
    expect(docToNote(noteToDoc(""))).toBe("");
    expect(noteSnippet("## Sunday\n\n- [ ] **Read** [John](https://example.test)")).toBe("Sunday Read John");
  });
});
