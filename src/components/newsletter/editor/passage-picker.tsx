/** Harvest-owned: a passage chosen from the Bible (the reader's own book and chapter list, then the verses), for a verse block or a day's reading. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft } from "lucide-react";
import { BookPicker } from "@/components/bible/book-picker";
import { useBackLayer } from "@/hooks/use-back-layer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { BibleClientProvider, useBibleClient } from "@/lib/bible/client";
import { DEFAULT_VERSION, formatReference } from "@/lib/bible/reference";
import type { BibleLanguageGroup } from "@/lib/bible/types";

type Chosen = { book: string; chapter: number };
type Props = {
  /** With the words: they are read in the chosen translation and must fit in `max`. Without: only the reference is made. */
  text?: { max: number };
  /** The longest reference the field holds. */
  referenceMax: number;
  onUse: (passage: { reference: string; text: string }) => void; onBack: () => void;
};

export function PassagePicker(props: Props) {
  return <BibleClientProvider owner={null}><Passage {...props} /></BibleClientProvider>;
}

function Passage({ text, referenceMax, onUse, onBack }: Props) {
  const t = useTranslations("NewsletterCampaigns.fields"), client = useBibleClient();
  const [chosen, setChosen] = useState<Chosen | null>(null), [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [version, setVersion] = useState(DEFAULT_VERSION), [groups, setGroups] = useState<readonly BibleLanguageGroup[]>([]);
  const [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  // The phone's Back takes one step back: from the verses to the books, from the books to the block.
  useBackLayer({ open: true, onOpenChange: (open) => { if (!open) onBack(); } });
  useBackLayer({ open: Boolean(chosen), onOpenChange: (open) => { if (!open) { setChosen(null); drop(); } } });
  const wantsText = Boolean(text);
  useEffect(() => {
    if (!wantsText) return;
    let live = true;
    // Without the list the King James stays chosen.
    void client.listVersions().then((found) => { if (live) setGroups(found); }, () => {});
    return () => { live = false; };
  }, [client, wantsText]);

  // An answer is used only if nothing was changed and the picker was not left while it was on its way.
  const asked = useRef(0);
  const drop = () => { asked.current += 1; setBusy(false); setProblem(""); };
  useEffect(() => () => { asked.current += 1; }, []);

  const first = Number(from) || undefined, last = Number(to) || first;
  const wrong = (from !== "" && !first) || (to !== "" && (!first || !last || last < first));
  async function use() {
    if (!chosen) return;
    setProblem("");
    const reference = (end: number | undefined) => formatReference({ ...chosen, ...(first ? { verse: first, endVerse: end } : {}) });
    // A whole chapter for a day's reading has no verse to look up.
    if (!text && !first) return onUse({ reference: reference(undefined).slice(0, referenceMax), text: "" });
    const mine = ++asked.current, dropped = () => mine !== asked.current;
    setBusy(true);
    try {
      const read = (verse: number, endVerse: number | undefined) => client.getVerses(version, { ...chosen!, verse, endVerse });
      // A reading may run long, so only its two ends are looked up; a verse block needs every word.
      const [verses, ending] = text ? [await read(first!, last), null] : [await read(first!, first), await read(last!, last)];
      if (dropped()) return;
      if (!verses.length || ending?.length === 0) return setProblem(t("verseNone"));
      if (!text) return onUse({ reference: reference(last).slice(0, referenceMax), text: "" });
      const words = verses.map((verse) => verse.segments.map((part) => part.text).join("")).join(" ").replace(/\s+/g, " ").trim();
      // Never cut short: a verse missing its end says something else.
      if (words.length > text.max) return setProblem(t("verseTooLong", { max: text.max }));
      // The translation is named with the reference, as quotations are.
      onUse({ reference: `${reference(verses.at(-1)!.number)} (${version})`.slice(0, referenceMax), text: words });
    } catch { if (!dropped()) setProblem(t("verseFailed")); } finally { if (!dropped()) setBusy(false); }
  }
  const number = (id: string, label: string, value: string, set: (value: string) => void) => <div className="space-y-2"><Label htmlFor={id}>{label}</Label>
    <Input id={id} type="number" inputMode="numeric" min={1} max={200} className="min-h-11" value={value} onChange={(event) => { set(event.target.value); drop(); }} /></div>;

  // The drawer's grey fields would draw a second box inside the book search.
  return <div className="space-y-4 [&_[cmdk-input]]:h-11! [&_[cmdk-input]]:rounded-none! [&_[cmdk-input]]:bg-transparent!" data-passage-picker="">
    <Button type="button" variant="ghost" className="min-h-11 self-start px-1" onClick={() => chosen ? (setChosen(null), drop()) : onBack()}><ChevronLeft aria-hidden="true" className="rtl:rotate-180" />{t("passageBack")}</Button>
    {!chosen ? <BookPicker onPick={(picked) => { setChosen({ book: picked.book, chapter: picked.chapter }); setFrom(picked.verse ? String(picked.verse) : ""); setTo(picked.endVerse ? String(picked.endVerse) : ""); }} /> : <>
      <p className="text-[15px] font-semibold">{formatReference(chosen)}</p>
      {text && groups.length > 0 && <div className="space-y-2"><Label htmlFor="passage-version">{t("translation")}</Label>
        <NativeSelect id="passage-version" className="w-full" value={version} onChange={(event) => { setVersion(event.target.value); drop(); }}>
          {groups.flatMap((group) => group.versions).map((one) => <NativeSelectOption key={one.code} value={one.code}>{one.name}</NativeSelectOption>)}
        </NativeSelect></div>}
      <div className="grid grid-cols-2 gap-3">{number("passage-from", t("fromVerse"), from, setFrom)}{number("passage-to", t("toVerse"), to, setTo)}</div>
      {problem && <p className="text-sm text-destructive" role="alert">{problem}</p>}
      {/* The drawer's own main button, as "Done" is drawn: one step, one blue button. */}
      <button type="button" className="min-h-12 w-full rounded-full bg-[var(--hv-blue)] text-[15px] font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50" data-passage-use="" disabled={busy || wrong || (Boolean(text) && !first)} onClick={() => void use()}>{t("usePassage")}</button>
    </>}
  </div>;
}
