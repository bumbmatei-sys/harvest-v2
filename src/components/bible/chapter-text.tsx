/** Harvest-owned: Bible text typography (no kit item renders scripture). Layout and flow from the founder's reader reference (12 Dec 2026): no card, a large chapter number at the start, italic section headings, superscript verse numbers. Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Bookmark, NotebookPen } from "lucide-react";
import { highlightFill } from "@/lib/bible/theme";
import type { BibleChapter, BibleSavedItem, BibleVerse } from "@/lib/bible/types";
import { rangeHas } from "@/lib/bible/reference";
import { cn } from "@/lib/utils";

type Block = { heading?: string; verses: BibleVerse[] };
/** Splits a chapter into paragraphs: a heading or a paragraph mark starts a new one. */
export function chapterBlocks(verses: readonly BibleVerse[]): Block[] {
  const blocks: Block[] = [];
  for (const verse of verses) {
    if (!blocks.length || verse.heading || verse.paragraph) blocks.push({ heading: verse.heading, verses: [] });
    blocks[blocks.length - 1].verses.push(verse);
  }
  return blocks;
}

/**
 * One chapter as continuous text. Each verse is a tappable span (keyboard: Tab, then Enter or Space) that opens the verse actions; highlights,
 * bookmarks and reflections saved on a verse are shown in place. `selected` underlines the verse whose actions are open.
 */
export function ChapterText({ chapter, saved, selected, onVerse, title }: {
  chapter: BibleChapter; saved: readonly BibleSavedItem[]; selected: number | null; /** Left out where a verse has no actions (a reading plan). */ onVerse?: (verse: number) => void; title: string;
}) {
  const t = useTranslations("Bible");
  const first = chapter.verses[0]?.number;
  return <section aria-label={title} data-chapter={`${chapter.book.code}.${chapter.chapter}`} className="scroll-mt-4">
    {chapterBlocks(chapter.verses).map((block, index) => <div key={index}>
      {block.heading && <h2 className="mt-7 mb-3 text-[1.05em] leading-snug font-normal italic first:mt-2" data-section-heading="">{block.heading}</h2>}
      <p className="mb-[0.9em]">
        {index === 0 && <span aria-hidden="true" data-chapter-number="" className="float-left me-2.5 mt-[0.08em] text-[3.3em] leading-[0.82] text-[var(--reading-muted,var(--muted-foreground))]">{chapter.chapter}</span>}
        {block.verses.map((verse) => {
          const marks = saved.filter((item) => rangeHas(item.range, { book: chapter.book.code, chapter: chapter.chapter }, verse.number));
          const highlight = marks.find((item) => item.kind === "highlight");
          const bookmarked = marks.some((item) => item.kind === "bookmark"), reflected = marks.some((item) => item.kind === "reflection");
          const open = () => onVerse?.(verse.number);
          return <span key={verse.number}>
            <span {...(onVerse ? { role: "button", tabIndex: 0, "aria-haspopup": "dialog" as const, onClick: open,
              onKeyDown: (event: React.KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } } } : {})} data-verse={verse.number} id={`v-${chapter.book.code}-${chapter.chapter}-${verse.number}`}
              className={cn(onVerse && "cursor-pointer", "rounded-sm box-decoration-clone outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[flash=true]:bg-[var(--reading-surface,var(--muted))]",
                highlight?.kind === "highlight" && highlightFill[highlight.color], selected === verse.number && "underline decoration-dotted decoration-2 underline-offset-[0.3em]")}>
              {verse.number === first && index === 0
                ? <span className="sr-only">{t("verseNumber", { number: verse.number })} </span>
                : <sup className="me-1 align-super text-[0.58em] text-[var(--reading-muted,var(--muted-foreground))] select-none"><span className="sr-only">{t("verseLabel")} </span>{verse.number}</sup>}
              {bookmarked && <><Bookmark aria-hidden="true" className="me-1 inline size-[0.75em] align-baseline fill-current text-[var(--reading-muted,var(--muted-foreground))]" /><span className="sr-only">{t("bookmarked")} </span></>}
              {reflected && <><NotebookPen aria-hidden="true" className="me-1 inline size-[0.75em] align-baseline text-[var(--reading-muted,var(--muted-foreground))]" /><span className="sr-only">{t("hasReflection")} </span></>}
              {verse.segments.map((segment, at) => segment.added ? <em key={at}>{segment.text}</em> : <span key={at}>{segment.text}</span>)}
            </span>{" "}
          </span>;
        })}
      </p>
    </div>)}
  </section>;
}
