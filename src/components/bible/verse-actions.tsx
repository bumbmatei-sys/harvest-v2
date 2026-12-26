/** Derived from Shadcn UI Kit item drawer2 (free), registry retrieved 2026-12-12, approved 2026-12-12 (Bible reader, approved 12 Dec with founder changes). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Bookmark, BookmarkMinus, Copy, NotebookPen, Share2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useBibleClient } from "@/lib/bible/client";
import { formatReference, rangeHas, readerHref } from "@/lib/bible/reference";
import { highlightSwatch } from "@/lib/bible/theme";
import { HIGHLIGHT_COLORS, type BibleSavedItem, type BibleVerse, type ChapterRef, type HighlightColor, type VerseRange } from "@/lib/bible/types";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

const verseText = (verse: BibleVerse) => verse.segments.map((segment) => segment.text).join("");

/**
 * The verse actions drawer (founder, 12 Dec 2026): the kit drawer's header (title and description), scrolling body and footer, as a bottom sheet
 * on Harvest's Sheet (no drawer library). The verse quoted, the highlight colours (theme accents; the chosen one again removes it), Bookmark, Write a
 * reflection (a second view with the kit footer's Save and Cancel), Copy and Share link. Saving needs a signed-in person; a visitor can copy and share.
 */
export function VerseActions({ open, onOpenChange, version, chapterRef, verse, saved, signedIn, onSaved, shareBase, startWriting = false }: {
  /** The app's configured public address, read by the page (site-address.ts). */ shareBase: string;
  /** Open straight on the note (the reader's "Add a note"), for a signed-in person. */ startWriting?: boolean;
  open: boolean; onOpenChange: (open: boolean) => void; version: string; chapterRef: ChapterRef; verse: BibleVerse;
  saved: readonly BibleSavedItem[]; signedIn: boolean; onSaved: () => void;
}) {
  const t = useTranslations("Bible"), client = useBibleClient();
  const range: VerseRange = { ...chapterRef, verse: verse.number };
  const mine = saved.filter((item) => rangeHas(item.range, chapterRef, verse.number) && item.range.verse === verse.number && (item.range.endVerse ?? item.range.verse) === verse.number);
  const highlight = mine.find((item) => item.kind === "highlight"), bookmark = mine.find((item) => item.kind === "bookmark");
  const reflection = mine.find((item) => item.kind === "reflection");
  const [writing, setWriting] = useState(startWriting && signedIn), [draft, setDraft] = useState(reflection?.kind === "reflection" ? reflection.text : ""), [busy, setBusy] = useState(false);
  const reference = formatReference(range), text = verseText(verse);
  // The translation's full name under a quoted verse, with its licence only where the app's own data says public domain.
  const [translation, setTranslation] = useState("");
  useEffect(() => {
    let gone = false;
    void client.listVersions().then((languages) => {
      const found = languages.flatMap((language) => language.versions).find((item) => item.code === version);
      if (found && !gone) setTranslation([found.name, /public domain/i.test(found.licence.name) ? found.licence.name : ""].filter(Boolean).join(" · "));
    }).catch(() => undefined);
    return () => { gone = true; };
  }, [client, version]);
  const quote = [`${text} ${reference} (${version})`, translation].filter(Boolean).join("\n");
  const link = () => new URL(readerHref(version, chapterRef, verse.number), shareBase || document.baseURI).toString();

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try { await action(); onSaved(); notify.success(done); return true; } catch { notify.error(t("actionFailed")); return false; } finally { setBusy(false); }
  }
  async function copy(value: string, done: string) {
    try { await navigator.clipboard.writeText(value); notify.success(done); } catch { notify.error(t("copyFailed")); }
  }
  async function share() {
    const url = link();
    if (typeof navigator.share === "function") { try { await navigator.share({ title: reference, text: quote, url }); return; } catch { /* closed or unsupported: copy instead */ } }
    await copy(url, t("linkCopied"));
  }
  const pick = (color: HighlightColor) => run(() => highlight?.kind === "highlight" && highlight.color === color ? client.personal.remove(highlight.id) : client.personal.setHighlight(version, range, color),
    highlight?.kind === "highlight" && highlight.color === color ? t("highlightRemoved") : t("highlighted"));
  const row = "h-auto min-h-12 w-full justify-start gap-3 rounded-none px-1 text-[15px] font-normal [&_svg]:size-5";

  const written = reflection?.kind === "reflection" ? reflection.text : "";
  // Closing for good (after any "discard?" question) leaves nothing half written behind.
  const close = (next: boolean) => { if (!next) { setWriting(false); setDraft(written); } onOpenChange(next); };
  return <Sheet open={open} onOpenChange={close}>
    <SheetContent busy={busy} dirty={writing && draft.trim() !== written.trim()} fit side="bottom" showCloseButton={false} data-verse-actions="" className="max-h-[85dvh] gap-0 rounded-t-[25px] p-0 lg:mx-auto lg:max-w-xl">
      {/* The shared sheet header: centred title, round X. */}
      <SheetHeader className="grid grid-cols-[44px_1fr_44px] items-center gap-2 px-4 pt-3 pb-2">
        <span aria-hidden="true" />
        <div className="min-w-0 text-center">
          <SheetTitle className="truncate text-[17px] font-[650] tracking-[-0.4px]">{reference}</SheetTitle>
          <SheetDescription className="sr-only">{version}</SheetDescription>
        </div>
        <button type="button" className="relative flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label={t("close")} data-sheet-dismiss="" onClick={() => close(false)}>
          <span className="grid size-[34px] place-items-center rounded-full bg-[var(--hv-close,var(--muted))]"><X aria-hidden="true" className="size-5 stroke-[1.75]" /></span></button>
      </SheetHeader>
      {writing ? <>
        <div className="no-scrollbar overflow-y-auto px-5 pb-3">
          <Textarea autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={t("reflectionLabel", { reference })} placeholder={t("reflectionPlaceholder")} className="min-h-40 text-base" maxLength={4000} data-reflection-input="" />
        </div>
        <SheetFooter className="grid grid-cols-2 gap-2 border-t px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => { setDraft(written); setWriting(false); }}>{t("cancel")}</Button>
          <Button type="button" className="min-h-11" disabled={busy || !draft.trim()} onClick={() => run(() => client.personal.saveReflection(version, range, draft.trim(), reflection?.id), t("reflectionSaved")).then((kept) => { if (kept) setWriting(false); })}>{t("save")}</Button>
        </SheetFooter>
      </> : <div className="no-scrollbar overflow-y-auto px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <blockquote className="border-s-2 ps-4 font-serif text-[17px] leading-relaxed">
          <p>{text}</p>
          <footer className="mt-2 font-sans text-xs text-muted-foreground">{version}</footer>
        </blockquote>
        {reflection?.kind === "reflection" && <p className="mt-3 rounded-xl border bg-card p-3 text-sm whitespace-pre-line shadow-soft" data-reflection-text="">{reflection.text}</p>}
        {signedIn ? <>
          <p className="mt-5 mb-2 text-xs font-medium text-muted-foreground" id="verse-highlight">{t("highlight")}</p>
          <div role="group" aria-labelledby="verse-highlight" className="flex flex-wrap gap-2">
            {HIGHLIGHT_COLORS.map((color) => {
              const on = highlight?.kind === "highlight" && highlight.color === color;
              return <button key={color} type="button" disabled={busy} aria-pressed={on} aria-label={t(`colors.${color}`)} onClick={() => pick(color)} data-highlight-color={color}
                className="grid size-11 place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <span className={cn("size-9 rounded-full border border-foreground/10", highlightSwatch[color], on && "ring-2 ring-foreground ring-offset-2 ring-offset-background")} />
              </button>;
            })}
          </div>
          <div className="mt-4 divide-y border-y">
            <Button type="button" variant="ghost" className={row} disabled={busy} data-verse-bookmark=""
              onClick={() => run(() => bookmark ? client.personal.remove(bookmark.id) : client.personal.addBookmark(version, range), bookmark ? t("bookmarkRemoved") : t("bookmarkSaved"))}>
              {bookmark ? <BookmarkMinus aria-hidden="true" /> : <Bookmark aria-hidden="true" />}{bookmark ? t("removeBookmark") : t("saveBookmark")}</Button>
            <Button type="button" variant="ghost" className={row} onClick={() => { setDraft(written); setWriting(true); }} data-verse-reflect=""><NotebookPen aria-hidden="true" />{reflection ? t("editReflection") : t("writeReflection")}</Button>
            {reflection && <Button type="button" variant="ghost" className={row} disabled={busy} onClick={() => run(() => client.personal.remove(reflection.id), t("reflectionDeleted"))}><Trash2 aria-hidden="true" />{t("deleteReflection")}</Button>}
            <Button type="button" variant="ghost" className={row} onClick={() => copy(quote, t("copied"))} data-verse-copy=""><Copy aria-hidden="true" />{t("copy")}</Button>
            <Button type="button" variant="ghost" className={row} onClick={share} data-verse-share=""><Share2 aria-hidden="true" />{t("shareLink")}</Button>
          </div>
        </> : <div className="mt-4 divide-y border-y">
          <Button type="button" variant="ghost" className={row} onClick={() => copy(quote, t("copied"))} data-verse-copy=""><Copy aria-hidden="true" />{t("copy")}</Button>
          <Button type="button" variant="ghost" className={row} onClick={share} data-verse-share=""><Share2 aria-hidden="true" />{t("shareLink")}</Button>
          <Button asChild variant="ghost" className={row}><Link href={`/sign-in?next=${encodeURIComponent(readerHref(version, chapterRef, verse.number))}`} prefetch={false}><Bookmark aria-hidden="true" />{t("signInToSave")}</Link></Button>
        </div>}
      </div>}
    </SheetContent>
  </Sheet>;
}
