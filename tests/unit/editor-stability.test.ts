import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { findScrollableAncestor, resolveReorderIndices } from "@/components/newsletter/editor/canvas";
import { validMoveIndices } from "@/components/newsletter/editor/row-list";

const read = (path: string) => readFileSync(path, "utf8");

describe("EmailCanvas drag & scroll helpers", () => {
  it("guards out-of-bounds, missing, and no-op drag indices", () => {
    const ids = ["a", "b", "c"];
    expect(resolveReorderIndices(ids, "a", "a")).toBeNull();
    expect(resolveReorderIndices(ids, "missing", "b")).toBeNull();
    expect(resolveReorderIndices(ids, "a", "missing")).toBeNull();
    expect(resolveReorderIndices([], "a", "b")).toBeNull();
    expect(resolveReorderIndices(ids, "a", "c")).toEqual({ from: 0, to: 2 });
    expect(resolveReorderIndices(ids, "c", "a")).toEqual({ from: 2, to: 0 });
  });

  it("finds the nearest scrollable ancestor before falling back to window", () => {
    const prev = globalThis.getComputedStyle;
    const styleMap = new WeakMap<object, { overflowY: string }>();
    globalThis.getComputedStyle = ((el: Element) => styleMap.get(el) ?? { overflowY: "visible" }) as typeof getComputedStyle;
    try {
      const outer = { parentElement: null, scrollHeight: 900, clientHeight: 400 } as unknown as HTMLElement;
      const middle = { parentElement: outer, scrollHeight: 500, clientHeight: 500 } as unknown as HTMLElement;
      const inner = { parentElement: middle, scrollHeight: 800, clientHeight: 300 } as unknown as HTMLElement;
      const leaf = { parentElement: inner, scrollHeight: 50, clientHeight: 50 } as unknown as HTMLElement;

      styleMap.set(outer, { overflowY: "auto" });
      styleMap.set(middle, { overflowY: "auto" });
      styleMap.set(inner, { overflowY: "visible" });

      expect(findScrollableAncestor(leaf)).toBe(outer);

      styleMap.set(outer, { overflowY: "visible" });
      expect(findScrollableAncestor(leaf)).toBeNull();

      styleMap.set(inner, { overflowY: "scroll" });
      expect(findScrollableAncestor(leaf)).toBe(inner);
      expect(findScrollableAncestor(null)).toBeNull();
    } finally {
      globalThis.getComputedStyle = prev;
    }
  });
});

describe("RowList move index guard", () => {
  it("rejects malformed, negative, out-of-bounds, and no-op indices", () => {
    expect(validMoveIndices(3, 0, 2)).toBe(true);
    expect(validMoveIndices(3, 2, 0)).toBe(true);
    expect(validMoveIndices(3, 1, 1)).toBe(false);
    expect(validMoveIndices(3, -1, 1)).toBe(false);
    expect(validMoveIndices(3, 0, -1)).toBe(false);
    expect(validMoveIndices(3, 0, 3)).toBe(false);
    expect(validMoveIndices(3, 3, 0)).toBe(false);
    expect(validMoveIndices(3, 0.5, 1)).toBe(false);
    expect(validMoveIndices(3, Number.NaN, 1)).toBe(false);
    expect(validMoveIndices(0, 0, 0)).toBe(false);
  });
});

describe("Editor stability & A11y source guards", () => {
  it("BlogEditor guards concurrent saves, queues follow-ups, wires unsaved guards, resets stale/words on discard, and guards IME Enter", () => {
    const src = read("src/components/blog/blog-editor.tsx");
    expect(src).toMatch(/if \(saving\.current\) \{[\s\S]*?queuedSave\.current =/);
    expect(src).toMatch(/while \(last && queuedSave\.current\)/);
    expect(src).toContain("useUnsavedWords(dirty || busy)");
    expect(src).toContain("useUnsavedChangesGuard(dirty || busy)");
    expect(src).toMatch(/<StickySaveBar[^>]*guard=\{false\}/);
    expect(src).toMatch(/function discard\(\) \{[\s\S]*?setWords\(countBodyWords\(/);
    expect(src).toMatch(/function discard\(\) \{[\s\S]*?setStale\(false\)/);
    expect(src).toContain('e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing');
    const enterMatches = src.match(/e\.nativeEvent\.isComposing/g) ?? [];
    expect(enterMatches.length).toBeGreaterThanOrEqual(2);
    expect(vi.fn).toBeDefined();
  });

  it("ArticleBlocksEditor preserves focus after Add sheet insert and announces empty-block Backspace removal with Undo", () => {
    const src = read("src/components/blog/article-blocks-editor.tsx");
    expect(src).toContain("onCloseAutoFocus=");
    expect(src).toContain("focusInsertedRef.current = true");
    expect(src).toContain('aria-live="polite"');
    expect(src).toContain('notify.success(message, {');
    expect(src).toContain('label: e("undo")');
  });

  it("CampaignEditor shows Retry on non-409 save failures and guards sendTest against double-taps and failed saves", () => {
    const src = read("src/components/newsletter/campaign-editor.tsx");
    expect(src).toContain('data-save-error=""');
    expect(src).toContain('data-save-retry=""');
    expect(src).toContain("if (testSendingRef.current) return;");
    expect(src).toContain("disabled={testSending}");
    expect(src).toContain('saveStateAfter === "error" || saveStateAfter === "conflict"');
  });

  it("EmailCanvas guards link trigger mousedown, IME Enter, scroll ancestor, and drag indices", () => {
    const src = read("src/components/newsletter/editor/canvas.tsx");
    expect(src).toContain('onMouseDown={(event) => event.preventDefault()}');
    expect(src).toContain('event.key === "Enter" && !event.nativeEvent.isComposing');
    expect(src).toContain("findScrollableAncestor(");
    expect(src).toContain("resolveReorderIndices(");
  });

  it("RowList eliminates render-time setState, guards drag indices, and meets 44px phone grip target", () => {
    const src = read("src/components/newsletter/editor/row-list.tsx");
    expect(src).not.toMatch(/if \(keys\.length !== items\.length\) setKeys\(/);
    expect(src).toContain("validMoveIndices(");
    expect(src).toMatch(/className="grid size-11 shrink-0 touch-none/);
  });
});
