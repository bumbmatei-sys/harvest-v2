"use client";
/**
 * The Personal landing of first-run onboarding (founder's mockup, 19 Dec 2026, "Your account is ready."): the goal's icon, then the real thing for it. Bible: a verse with a real
 * highlight (the reader's own client). Others: the first approved Discover listing with Discover's own save. An Example badge marks the mockup's placeholder, shown only where
 * Discover has nothing; it has no save. "Go to Home" opens the free Home.
 */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { BibleClientProvider, useBibleClient } from "@/lib/bible/client";
import type { VerseRange } from "@/lib/bible/types";
import { landingHighlightColor, personalGoalIcons, type PersonalGoalId } from "@/lib/first-run";
import { Button } from "@/components/ui/button";
import { Brand, Heading, Primary } from "./first-run";
import { Cover, Ic } from "./scenes";
import "./onboarding.css";

export type LandingItem = { type: "community" | "course" | "product"; id: string; name: string; meta: string; cover: string | null; saved: boolean };
export type LandingVerse = { reference: string; version: string; number: number; text: string; range: VerseRange };

function Highlight({ verse }: { verse: LandingVerse }) {
  const t = useTranslations("Onboarding.landing"), client = useBibleClient();
  const [mark, setMark] = useState<string | null>(null), [error, setError] = useState(false), [busy, setBusy] = useState(false);
  async function toggle() {
    if (busy) return;
    setBusy(true); setError(false);
    try {
      if (mark) { await client.personal.remove(mark); setMark(null); }
      else setMark((await client.personal.setHighlight(verse.version, verse.range, landingHighlightColor)).id);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <>
    <div className="ob-panel"><small>{t("bibleLine", { reference: verse.reference, version: verse.version })}</small>
      <div className="ob-quote"><small>{t("verse", { n: verse.number })}</small> <span className={mark ? "ob-mark" : undefined}>{verse.text}</span></div></div>
    <Button type="button" className="ob-secondary" aria-pressed={mark !== null} disabled={busy} onClick={() => void toggle()}>{mark ? <><Check aria-hidden="true" width={16} height={16} strokeWidth={1.7} /> {t("highlighted")}</> : t("highlight", { n: verse.number })}</Button>
    {error && <p role="alert" className="ob-alert">{t("highlightFailed")}</p>}</>;
}

function Listing({ goal, item }: { goal: Exclude<PersonalGoalId, "bible">; item: LandingItem | null }) {
  const t = useTranslations("Onboarding.landing");
  const [saved, setSaved] = useState(item?.saved ?? false), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const name = item?.name ?? t(`examples.${goal}.name`), meta = item?.meta ?? t(`examples.${goal}.meta`);
  async function toggle() {
    if (!item || busy) return;
    setBusy(true); setError(false);
    try {
      const response = await fetch("/api/discover/saves", { method: saved ? "DELETE" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: item.type, id: item.id }) });
      if (!response.ok) setError(true); else setSaved(!saved);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <>
    <div className="ob-panel"><Cover title={name} kind={goal === "church" ? 1 : 2} sub={t("discover")} image={item?.cover} />
      <div className="ob-between"><h3>{name}</h3>{!item && <span className="ob-badge">{t("example")}</span>}</div><p>{meta}</p></div>
    {item && <Button type="button" className="ob-secondary" aria-pressed={saved} disabled={busy} onClick={() => void toggle()}>{saved ? <><Check aria-hidden="true" width={16} height={16} strokeWidth={1.7} /> {t("saved")}</> : t("save")}</Button>}
    {error && <p role="alert" className="ob-alert">{t("saveFailed")}</p>}</>;
}

export function PersonalLanding({ goal, home, owner, item = null, verse = null }: { goal: PersonalGoalId; home: string; owner: string; item?: LandingItem | null; verse?: LandingVerse | null }) {
  const t = useTranslations("Onboarding"), l = useTranslations("Onboarding.landing");
  return <div className="ob" data-onboarding="personal-landing">
    <main id="main-content" tabIndex={-1} className="ob-app"><section className="ob-screen">
      <header className="ob-header"><Brand /><span className="ob-badge">{l("badge")}</span></header>
      <div className="ob-bigicon"><Ic name={personalGoalIcons[goal]} size={29} /></div>
      <Heading title={t(`pgoal.goals.${goal}`)} lead={l("lead")} eyebrow={l("eyebrow")} />
      {goal === "bible" ? (verse && <BibleClientProvider owner={owner}><Highlight verse={verse} /></BibleClientProvider>) : <Listing goal={goal} item={item} />}
      <footer className="ob-footer"><Primary onClick={() => window.location.replace(home)}>{l("home")}</Primary></footer>
    </section></main>
  </div>;
}
