/** Harvest-owned: a lesson's text with the full writing toolbar of Docs (the sales page's surface). Notes in docs/ui-sources.md. */
"use client";
import "@/components/docs/docs-prose.css";
import { useRef } from "react";
import { DocEditorSurface, type SurfaceHandle } from "@/components/docs/doc-editor-surface";
import type { DocContent } from "@/lib/docs";

/** No sub-pages, mentions or templates inside a lesson. */
const excluded = ["suggestSubpage", "suggestPage", "template", "mention", "toc", "stickyToc"];

export default function LessonTextEditor({ value, label, disabled, onChange, flush = false, placeholder }: { value: DocContent; label: string; disabled: boolean; onChange: (content: DocContent) => void;
  /** The text is the page itself, with no box around it. */ flush?: boolean; placeholder?: string }) {
  const surface = useRef<SurfaceHandle | null>(null);
  return <div className={flush ? undefined : "rounded-md border"} data-lesson-text="">
    <DocEditorSurface content={value} readOnly={disabled} showToolbar={!disabled} handleRef={surface} label={label} bodyClassName={flush ? "w-full px-1" : "min-h-48 w-full px-4 pb-6 pt-2"} placeholder={placeholder}
      slashExclude={excluded} mentions={false} noMedia onChange={(read) => onChange(read())} onNewPage={() => {}} onInsert={() => {}} mentionSource={async () => []} onOutline={() => {}} onStats={() => {}} />
  </div>;
}
