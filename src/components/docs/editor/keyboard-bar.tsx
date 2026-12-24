"use client";
import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { EditorToolbar } from "@/components/docs/editor/toolbar";

/**
 * Phones: the formatting row shows only while the text is being edited, docked to the top of the on-screen keyboard. The visual viewport is the part
 * of the page the keyboard leaves visible, so the row sits at its bottom edge (the screen's bottom when no keyboard is up). It stays while one of its
 * own menus has focus, and Close hides the keyboard.
 */
export function KeyboardBar({ editor, onPlus, onPicture, short = false, linkHref }: { editor: Editor; onPlus: () => void; onPicture?: () => void; short?: boolean; linkHref?: (value: unknown) => string | null }) {
  const [focused, setFocused] = useState(editor.isFocused), [offset, setOffset] = useState(0), bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The row appears only once a press on the text is over. Drawn while the finger (or button) is still down, it can sit under it: the release then lands on
    // the row, the editor never takes the tapped position and what is typed next goes where the cursor was before (the start of the note).
    let pressed = false;
    const down = () => { pressed = true; };
    const up = () => { if (!pressed) return; pressed = false; setTimeout(() => { if (!editor.isDestroyed && editor.isFocused) setFocused(true); }, 0); };
    const text = editor.view.dom;
    text.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    const focus = () => { if (!pressed) setFocused(true); };
    const blur = () => setTimeout(() => {
      const active = document.activeElement;
      if (active && (bar.current?.contains(active) || active.closest('[role="menu"], [data-docs-link]'))) return;
      setFocused(editor.isFocused);
    }, 0);
    editor.on("focus", focus); editor.on("blur", blur);
    return () => { editor.off("focus", focus); editor.off("blur", blur); text.removeEventListener("pointerdown", down); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [editor]);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const place = () => setOffset(Math.max(0, window.innerHeight - view.height - view.offsetTop));
    place();
    view.addEventListener("resize", place); view.addEventListener("scroll", place);
    return () => { view.removeEventListener("resize", place); view.removeEventListener("scroll", place); };
  }, []);
  // The line being typed stays above the row: the page gets room for the keyboard and the row, and scrolls when the cursor would go under them.
  useEffect(() => {
    const scroller = focused ? editor.view.dom.closest<HTMLElement>("[data-docs-scroll]") : null;
    if (!scroller) return;
    scroller.style.paddingBottom = `${offset + (bar.current?.offsetHeight ?? 0)}px`;
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!bar.current || editor.isDestroyed) return;
        const under = editor.view.coordsAtPos(editor.state.selection.head).bottom + 8 - bar.current.getBoundingClientRect().top;
        if (under > 0) scroller.scrollTop += under;
      });
    };
    follow();
    editor.on("selectionUpdate", follow); editor.on("update", follow);
    window.addEventListener("resize", follow);
    // Also when the text or the space around it changes size after the keystroke (a late layout, a new line wrap).
    const sizes = new ResizeObserver(follow);
    sizes.observe(scroller); sizes.observe(editor.view.dom);
    return () => { sizes.disconnect(); cancelAnimationFrame(frame); editor.off("selectionUpdate", follow); editor.off("update", follow); window.removeEventListener("resize", follow); scroller.style.paddingBottom = ""; };
  }, [editor, focused, offset]);
  if (!focused) return null;
  return <div ref={bar} data-docs-keyboard-bar className="fixed inset-x-0 z-40 border-t bg-card pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] shadow-[0_-2px_8px_color-mix(in_srgb,var(--shadow-color,black)_8%,transparent)] lg:hidden"
    style={{ bottom: offset ? offset : "env(safe-area-inset-bottom)" }}>
    <EditorToolbar editor={editor} variant="keyboard" short={short} linkHref={linkHref} onPlus={onPlus} onPicture={onPicture} onClose={() => setFocused(false)} />
  </div>;
}
