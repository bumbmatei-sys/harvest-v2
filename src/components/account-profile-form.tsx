"use client";
import { heldFetch } from "@/lib/session-held";
import { SignInAgainLine } from "@/components/sign-in-again";
import { useRef, useState } from "react";
import { SaveClash } from "@/components/save-clash";
import { theirSave } from "@/lib/their-save";
import { settle, threeWay } from "@/lib/three-way";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import { SavedStatus } from "@/components/settings/saved-status";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { preferredLanguages, type PreferredLanguage } from "@/i18n/locale";
import { useHydrated } from "@/hooks/use-hydrated";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FormSection } from "@/components/form-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Initial = { name: string; locale: string | null; cityRegion: string | null };
// Only "Explore later" works until the community, course and church destinations exist.
const paths = [["explore_later", "exploreLater", true], ["find_community", "findCommunity", false], ["bible_course", "bibleCourse", false], ["find_church", "findChurch", false]] as const;

export function AccountProfileForm({ initial, mode, from }: { initial: Initial; mode: "onboarding" | "profile"; from?: string }) {
  const t = useTranslations("AccountProfile"), languages = useTranslations("Profile"), router = useRouter(), hydrated = useHydrated();
  const [name, setName] = useState(initial.name), [locale, setLocale] = useState(initial.locale ?? "auto"), [city, setCity] = useState(initial.cityRegion ?? "");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  // The profile saves by itself (founder decision: no Save buttons in Settings); onboarding keeps its Save and continue.
  // What the server last confirmed, and what the fields hold now: a save names the first, so another device's newer values are not written over.
  const base = useRef<Initial>(initial), typed = useRef({ name: initial.name, locale: initial.locale ?? "auto", city: initial.cityRegion ?? "" });
  const [theirs, setTheirs] = useState<Initial | null>(null), [both, setBoth] = useState<(keyof Initial)[]>([]);
  const sent = (): Initial => ({ name: typed.current.name.trim() || base.current.name, locale: typed.current.locale === "auto" ? null : typed.current.locale, cityRegion: typed.current.city.trim() || null });
  function show(next: Initial) {
    // An emptied name field stays empty: the stored name is never written into it while the person types another.
    const shownName = typed.current.name.trim() ? next.name : typed.current.name;
    typed.current = { name: shownName, locale: next.locale ?? "auto", city: next.cityRegion ?? "" };
    setName(shownName); setLocale(next.locale ?? "auto"); setCity(next.cityRegion ?? "");
  }
  // Saves with no answer yet (on their way, or the answer was lost), and the order of answers: one that comes after a newer save's success says nothing.
  const unanswered = useRef<Initial[]>([]), made = useRef(0), answered = useRef(0);
  const auto = useSettingsAutosave<true>(async () => {
    const body = sent(), order = ++made.current, pending = unanswered.current.slice(-20);
    unanswered.current.push(body);
    try {
      const { response, leave } = await heldFetch("/api/account/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, was: base.current, ...(pending.length ? { pending } : {}) }), keepalive: true });
      if (order < answered.current) return true;
      if (leave) { router.replace("/sign-in?personal=1"); return true; }
      if (!response.ok) {
        // Refused: this one is certainly not stored.
        if (response.status < 500) unanswered.current = unanswered.current.filter((earlier) => earlier !== body);
        const answer = await response.json().catch(() => ({})) as { details?: Record<string, unknown> };
        const stored = theirSave<Initial>({ status: response.status, details: answer.details });
        const values = stored && { name: stored.name, locale: stored.locale, cityRegion: stored.cityRegion };
        setTheirs(values);
        setBoth(values ? threeWay<Initial>(base.current, sent(), values).clashes : []);
        return false;
      }
      answered.current = order;
      unanswered.current = [];
      const saved = await response.json() as Initial, now = sent();
      base.current = { name: saved.name, locale: saved.locale, cityRegion: saved.cityRegion };
      setTheirs(null);
      // Another device's value arrives in a field that was not typed in since it was sent.
      if (now.name === body.name && now.locale === body.locale && now.cityRegion === body.cityRegion) show(base.current);
      router.refresh();
      return true;
    } catch { return false; }
  });
  function change(next: { name?: string; locale?: string; city?: string }, immediate = false) {
    typed.current = { ...typed.current, ...next };
    // An empty name is never sent (the stored one stays), and it holds nothing else back.
    if (mode !== "profile") return;
    auto.schedule(true);
    if (immediate) auto.flush();
  }
  function choose(keep: "mine" | "theirs") {
    if (!theirs) return;
    const value = settle<Initial>(base.current, sent(), theirs, keep);
    base.current = theirs;
    setTheirs(null);
    show(value);
    auto.schedule(true);
    auto.flush();
  }
  // A person who arrives without a name is not warned before they have used the field.
  const [nameUsed, setNameUsed] = useState(false);
  const nameMissing = mode === "profile" && !name.trim() && (nameUsed || initial.name.trim() !== "");
  const welcome = `/account/welcome${from ? `?from=${encodeURIComponent(from)}` : ""}`;
  const values = () => ({ name: name.trim(), locale: locale === "auto" ? null : locale, cityRegion: city.trim() || null });

  async function send(url: string, method: string, body: unknown, next?: string) {
    setBusy(true); setError("");
    try {
      const { response, leave } = await heldFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (leave) { router.replace("/sign-in?personal=1"); return; }
      if (!response.ok) { setError(t("saveFailed")); return; }
      if (next) { router.replace(next); return; }
      router.refresh();
    } catch { setError(t("connectionFailed")); }
    finally { setBusy(false); }
  }
  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "onboarding") void send("/api/account/onboarding", "POST", { action: "save", ...values() }, welcome);
  }
  const labels = { name: t("name"), locale: t("language"), cityRegion: t("city") };
  const theirText = (key: keyof Initial) => key === "locale" ? (theirs!.locale ? languages(`languages.${theirs!.locale as PreferredLanguage}`) : t("automatic")) : theirs![key] ?? "";
  return <form onSubmit={submit} className="space-y-5">
    {theirs && <SaveClash device theirs={both.map((key) => ({ label: labels[key], value: theirText(key) }))} onMine={() => choose("mine")} onTheirs={() => choose("theirs")} />}
    <Field><FieldLabel htmlFor="account-name">{t("name")}</FieldLabel>
      <Input id="account-name" className="min-h-11" value={name} onChange={(e) => { setName(e.target.value); setNameUsed(true); change({ name: e.target.value }); }} onBlur={() => { if (hydrated) setNameUsed(true); auto.flush(); }} maxLength={100} autoComplete="name" required disabled={!hydrated || busy} aria-invalid={nameMissing} aria-describedby={nameMissing ? "account-name-missing" : undefined} />
      {nameMissing && <p id="account-name-missing" role="alert" className="text-sm text-destructive">{t("nameMissing")}</p>}</Field>
    <Field><FieldLabel htmlFor="account-locale">{t("language")}</FieldLabel>
      <Select value={locale} onValueChange={(value) => { setLocale(value); change({ locale: value }, true); }} disabled={!hydrated || busy}>
        <SelectTrigger className="min-h-11" id="account-locale" aria-describedby="account-locale-note"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="auto">{t("automatic")}</SelectItem>{preferredLanguages.map((code: PreferredLanguage) => <SelectItem key={code} value={code}>{languages(`languages.${code}`)}</SelectItem>)}</SelectContent>
      </Select><FieldDescription id="account-locale-note">{languages("englishOnly")}</FieldDescription></Field>
    <Field><FieldLabel htmlFor="account-city">{t("city")}</FieldLabel>
      <Input id="account-city" className="min-h-11" value={city} onChange={(e) => { setCity(e.target.value); change({ city: e.target.value }); }} onBlur={auto.flush} maxLength={200} autoComplete="address-level2" disabled={!hydrated || busy} /></Field>
    {mode === "onboarding" && <FormSection as="fieldset" title={t("firstStep")}>
      <RadioGroup value="explore_later" aria-label={t("firstStep")}>
        {paths.map(([value, key, enabled]) => <label key={value} htmlFor={`path-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 py-2">
          <RadioGroupItem id={`path-${value}`} value={value} disabled={!enabled} />
          <span className="flex-1">{t(key)}</span>
          {!enabled && <Badge variant="secondary">{t("comingSoon")}</Badge>}
        </label>)}
      </RadioGroup>
    </FormSection>}
    {mode === "profile" ? error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : <SignInAgainLine>{error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}</SignInAgainLine>}
    {mode === "profile" ? !theirs && <SavedStatus state={nameMissing && auto.state !== "error" ? "incomplete" : auto.state} silent={nameMissing && auto.state !== "error"} className="st-saved flex items-center gap-1.5 whitespace-nowrap" /> : <div className="flex flex-wrap gap-3">
      <Button className="min-h-11" disabled={!hydrated || busy || !name.trim()}>{t(busy ? "saving" : "saveContinue")}</Button>
      <Button type="button" variant="outline" className="min-h-11" disabled={!hydrated || busy} onClick={() => void send("/api/account/onboarding", "POST", { action: "skip" }, welcome)}>{t("skip")}</Button>
    </div>}
  </form>;
}
