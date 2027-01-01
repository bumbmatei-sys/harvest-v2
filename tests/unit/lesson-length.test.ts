import { describe, expect, it } from "vitest";
import { lessonBodyBytes, oversizedLesson, sameForm, type CatalogForm, type LessonForm } from "@/lib/catalog";

const lesson = (title: string, ...texts: string[]) => ({ title, body: { type: "doc", content: texts.map((text) => ({ type: "paragraph", attrs: { textAlign: null }, content: [{ type: "text", text }] })) } }) as unknown as LessonForm;

describe("a lesson too long to store", () => {
  it("is none while every lesson fits", () => expect(oversizedLesson([lesson("A", "short"), lesson("B", "x".repeat(lessonBodyBytes - 200))])).toBeUndefined());
  it("is the first that does not, counted in bytes", () => expect(oversizedLesson([lesson("A", "short"), lesson("B", "ă".repeat(15_000)), lesson("C", "x".repeat(29_000))])?.title).toBe("B"));
  it("includes one paragraph longer than the editor can clean", () => expect(oversizedLesson([lesson("A", "x".repeat(30_000))])?.title).toBe("A"));
  it("does not count what the server drops", () => {
    const padded = lesson("A", "short");
    (padded.body as unknown as { content: { attrs: Record<string, string> }[] }).content[0].attrs = { unknown: "x".repeat(lessonBodyBytes) };
    expect(oversizedLesson([padded])).toBeUndefined();
  });
});

describe("asked again on every keystroke", () => {
  const counted = (text: string) => {
    let reads = 0;
    const one = lesson("A", text);
    (one.body as unknown as { toJSON: () => unknown }).toJSON = function (this: { type: string; content: unknown }) { reads += 1; return { type: this.type, content: this.content }; };
    return { one, reads: () => reads };
  };
  it("does not measure a text that has not changed", () => {
    const { one, reads } = counted("short");
    for (let i = 0; i < 5; i++) oversizedLesson([one]);
    expect(reads()).toBe(1);
  });
  it("does not read the other lessons to see that one has changed", () => {
    const { one, reads } = counted("short");
    const form = { title: "t", lessons: [one, lesson("B", "typed")] } as unknown as CatalogForm;
    expect(sameForm(form, { ...form, lessons: [one, lesson("B", "typed more")] })).toBe(false);
    expect(sameForm(form, { ...form, lessons: [one, lesson("B", "typed")] })).toBe(true);
    expect(sameForm(form, { ...form, lessons: [one] })).toBe(false);
    expect(sameForm(form, { ...form, title: "u" })).toBe(false);
    expect(reads()).toBe(0);
  });
});
