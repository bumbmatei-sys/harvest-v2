import { describe, expect, it } from "vitest";
import { lessonBodyBytes, oversizedLesson, type LessonForm } from "@/lib/catalog";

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
