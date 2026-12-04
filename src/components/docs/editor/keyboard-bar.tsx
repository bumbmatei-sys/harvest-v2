"use client";
import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { EditorToolbar } from "@/components/docs/editor/toolbar";

/**
 * Phones: the formatting row shows only while the text is being edited, docked to the top of the on-screen keyboard. The visual viewport is the part
 * of the page the keyboard leaves visible, so the row sits at its bottom edge (the screen's bottom when no keyboard is up). It stays while one of its
 * own menus has focus, and Close hides the keyboard.
 */
export function KeyboardBar({ editor, onPlus }: { editor: Editor; onPlus: () => void }) {
  const [focused, setFocused] = useState(editor.isFocused), [offset, setOffset] = useState(0), bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const focus = () => setFocused(true);
    const blur = () => setTimeout(() => {
      const active = document.activeElement;
      if (active && (bar.current?.contains(active) || active.closest('[role="menu"]'))) return;
      setFocused(editor.isFocused);
    }, 0);
    editor.on("focus", focus); editor.on("blur", blur);
    return () => { editor.off("focus", focus); editor.off("blur", blur); };
  }, [editor]);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const place = () => setOffset(Math.max(0, window.innerHeight - view.height - view.offsetTop));
    place();
    view.addEventListener("resize", place); view.addEventListener("scroll", place);
    return () => { view.removeEventListener("resize", place); view.removeEventListener("scroll", place); };
  }, []);
  if (!focused) return null;
  return <div ref={bar} data-docs-keyboard-bar className="fixed inset-x-0 z-40 border-t bg-card pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] shadow-[0_-2px_8px_color-mix(in_srgb,var(--shadow-color,black)_8%,transparent)] lg:hidden"
    style={{ bottom: offset ? offset : "env(safe-area-inset-bottom)" }}>
    <EditorToolbar editor={editor} variant="keyboard" onPlus={onPlus} onClose={() => setFocused(false)} />
  </div>;
}
