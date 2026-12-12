import { describe, expect, it } from "vitest";
import { dictatedText, heardText, speechRecognition } from "@/lib/social/dictation";

describe("composer dictation (M17)", () => {
  it("adds what was heard after the text already there, with one space", () => {
    expect(dictatedText("", "hello church")).toBe("hello church");
    expect(dictatedText("Sunday at ten", " see you there ")).toBe("Sunday at ten see you there");
    expect(dictatedText("Line one\n", "line two")).toBe("Line one\nline two");
    expect(dictatedText("Unchanged", "   ")).toBe("Unchanged");
  });
  it("joins final and still-heard parts in order", () => {
    expect(heardText([{ transcript: "Join us", isFinal: true }, { transcript: " this Sunday", isFinal: false }])).toBe("Join us this Sunday");
    expect(heardText([])).toBe("");
  });
  it("finds the standard or prefixed recognition, and nothing elsewhere", () => {
    class Recognition {}
    expect(speechRecognition({ SpeechRecognition: Recognition })).toBe(Recognition);
    expect(speechRecognition({ webkitSpeechRecognition: Recognition })).toBe(Recognition);
    expect(speechRecognition({})).toBeNull();
    expect(speechRecognition(undefined)).toBeNull();
  });
});
