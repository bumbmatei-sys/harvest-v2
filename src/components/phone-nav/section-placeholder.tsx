"use client";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { ListSkeleton } from "@/components/crm/record-skeletons";

/** What the section swipe drives: the placeholder's element (to place and animate it), and showing or emptying it. */
export type SectionPlaceholderHandle = { readonly element: HTMLDivElement | null; show: () => void; hide: () => void };

/**
 * What a phone section swipe or pill tap shows until the new section has rendered: the shared list skeleton (no new kit item), below the header.
 * Empty and hidden at rest, so no page carries a second loading skeleton; `show` renders it synchronously (only this small part, never the shell)
 * so the swipe can slide it in on the same frame as the release. Positioned and animated by src/components/phone-nav/section-swipe.ts.
 */
export function SectionPlaceholder({ handle, label }: { handle: Ref<SectionPlaceholderHandle>; label: string }) {
  const [active, setActive] = useState(false);
  const element = useRef<HTMLDivElement>(null);
  useImperativeHandle(handle, () => ({
    get element() { return element.current; },
    show: () => flushSync(() => setActive(true)),
    hide: () => setActive(false),
  }), []);
  return <div ref={element} hidden={!active} data-section-placeholder className="pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden lg:hidden">
    {active && <div className="p-4"><ListSkeleton label={label} /></div>}
  </div>;
}
