/** Harvest-owned: a lesson's text with the full writing toolbar of Docs (the sales page's surface). Notes in docs/ui-sources.md. */
"use client";
import "@/components/docs/docs-prose.css";
import { useRef } from "react";
import { DocEditorSurface, type SurfaceHandle } from "@/components/docs/doc-editor-surface";
import { safeLessonHref, type DocContent } from "@/lib/docs";
import { useState } from "react";
import { useTranslations } from "next-intl";

/** The first address in pasted HTML that a lesson cannot keep. */
function refusedIn(html: string) {
  const anchors = new DOMParser().parseFromString(html, "text/html").querySelectorAll("a[href]");
  return Array.from(anchors, (a) => a.getAttribute("href") ?? "").find((href) => href && !href.startsWith("#") && !safeLessonHref(href)) ?? null;
}

/** No sub-pages, mentions or templates inside a lesson. */
const excluded = ["suggestSubpage", "suggestPage", "template", "mention", "toc", "stickyToc"];

export default function LessonTextEditor({ value, label, disabled, onChange, flush = false, placeholder, shortBar = false }: { value: DocContent; label: string; disabled: boolean; onChange: (content: DocContent) => void;
  /** The text is the page itself, with no box around it. */ flush?: boolean; placeholder?: string; /** The phone writing row in its short form. */ shortBar?: boolean }) {
  const surface = useRef<SurfaceHandle | null>(null), t = useTranslations("Catalog.lessons");
  // A pasted link that cannot be kept is said, not dropped in silence.
  const [refused, setRefused] = useState<string | null>(null);
  return <div className={flush ? undefined : "rounded-md border"} data-lesson-text="">
    <DocEditorSurface content={value} readOnly={disabled} showToolbar={!disabled} handleRef={surface} label={label} bodyClassName={flush ? "w-full px-1" : "min-h-48 w-full px-4 pb-6 pt-2"} placeholder={placeholder}
      slashExclude={excluded} mentions={false} linkHref={safeLessonHref} pasteHtml={(html) => { setRefused(refusedIn(html)); return html; }} noMedia shortBar={shortBar} onChange={(read) => onChange(read())} onNewPage={() => {}} onInsert={() => {}} mentionSource={async () => []} onOutline={() => {}} onStats={() => {}} />
    {refused && <p role="alert" className="px-1 py-1 text-xs break-all text-destructive" data-lesson-refused-link="">{t("linkRefused", { link: refused.slice(0, 120) })}</p>}
  </div>;
}
