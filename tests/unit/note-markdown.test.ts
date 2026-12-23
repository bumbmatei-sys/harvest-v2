import { describe, expect, it } from "vitest";
import { docToNote, notePasteHtml, noteSnippet, noteToDoc } from "@/lib/note-markdown";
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
  it("keeps pasted text as text: tags, handlers and script links stay harmless", () => {
    const html = notePasteHtml('<p>Dear &lt;name&gt;, welcome</p><p>&lt;img src=x onerror=alert(1)&gt;</p><p>[x](javascript:alert(1))</p><ul data-type="taskList"><li data-checked="false">pray</li></ul>');
    expect(html).toContain("Dear &lt;name&gt;, welcome");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<img");
    expect(html).not.toContain('href="javascript');
    expect(html).not.toContain("☐");
  });
  const run = (value: string, ...marks: string[]) => ({ type: "text", text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
  const typedBlocks: [string, DocNode][] = [
    ["a bold with a space at its edge", { type: "paragraph", content: [run("Heard "), run("today ", "bold"), run("at church")] }],
    ["italic against punctuation", { type: "paragraph", content: [run("see"), run("(John)", "italic"), run("now")] }],
    ["bold that Markdown can hold beside one it cannot", { type: "paragraph", content: [run("a "), run("fine", "bold"), run(" and x"), run("(y)", "bold"), run("z")] }],
    ["an address with underscores", { type: "paragraph", content: [run("See http://example.test/a_b_c, www.example.test/x_y or first_last@example.test (today)")] }],
    ["a list starting at five", { type: "orderedList", attrs: { start: 5 }, content: [{ type: "listItem", content: [paragraph("five")] }, { type: "listItem", content: [paragraph("six")] }] }],
    ["a trailing space", { type: "paragraph", content: [run("Hi (there) ")] }],
  ];
  it.each(typedBlocks)("writes, reads and writes %s the same", (_name, block) => {
    const first = docToNote({ type: "doc", content: [block] }), again = docToNote(noteToDoc(first));
    expect(again).toBe(first);
    expect(noteToDoc(again)).toEqual(noteToDoc(first));
    expect(first).not.toMatch(/\\[_().]/);
    expect(noteToDoc(first).content!.map(read).join("").replace(/\s+$/, "")).toBe(block.type === "orderedList" ? "fivesix" : read(block).replace(/\s+$/, ""));
  });
  it("keeps what Markdown can hold and the numbering", () => {
    expect(docToNote({ type: "doc", content: [typedBlocks[0][1]] })).toBe("Heard **today** at church");
    expect(docToNote({ type: "doc", content: [typedBlocks[2][1]] })).toContain("**fine**");
    expect(docToNote({ type: "doc", content: [typedBlocks[4][1]] })).toBe("5. five\n6. six");
  });
  it("never cuts a very long block", () => {
    const body = "word ".repeat(6000).trim();
    expect(noteToDoc(body).content!.map(read).join("")).toBe(body);
    expect(docToNote({ type: "doc", content: [...noteToDoc(body).content!, paragraph("Added")] }, body).startsWith(body)).toBe(true);
  });
  const item = (type: string, ...content: DocNode["content"] & object) => ({ type, ...(type === "taskItem" ? { attrs: { checked: true } } : {}), content: [{ type: "paragraph", content }] });
  const breaks = { type: "hardBreak" };
  it.each([["bulletList", "listItem"], ["taskList", "taskItem"]])("keeps a %s a list when one item holds an empty line or a line starting with space", (list, child) => {
    for (const odd of [[run("one"), breaks, breaks, run("two")], [run("one"), breaks, run("  two")]]) {
      const saved = docToNote({ type: "doc", content: [{ type: list, content: [item(child, run("plain")), item(child, ...odd), item(child, run("last"))] }] });
      const back = noteToDoc(saved).content!;
      expect(back.map((node) => node.type), saved).toEqual([list]);
      expect(back[0].content).toHaveLength(3);
      for (const word of ["plain", "one", "two", "last"]) expect(back.map(read).join("")).toContain(word);
      if (list === "taskList") expect(back[0].content!.map((node) => node.attrs?.checked)).toEqual([true, true, true]);
      expect(saved).not.toContain("\\-");
      expect(docToNote(noteToDoc(saved))).toBe(saved);
    }
  });
});
