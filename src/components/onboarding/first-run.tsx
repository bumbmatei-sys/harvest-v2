"use client";
/**
 * First-run onboarding, the founder's mockup built on the real flows (docs/design/reference/onboarding/onboarding-reference.html, 19 Dec 2026). Welcome, the tour, the email and
 * code (the same email-code sign-in as /sign-in), Email verified, the profile (saved to the account), then Personal (a goal, then the real page for it) or Ministry (type,
 * name and time zone, goal, plan; the ministry is created through POST /api/workspaces and opens the real create screen of the goal, or Home). No demo: nothing here
 * is local, simulated or prefilled. Buttons, inputs and the select are the shared primitives; styles are `.ob-*` in onboarding.css, colours --ob-* tokens.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Check, ChevronLeft, Lock, Clock, UserRound } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { forgetOthersAfterSignIn } from "@/lib/offline-files";
import { forgetBibleDataAfterSignIn } from "@/lib/bible/device-store";
import { signInDestination } from "@/lib/sign-in-destination";
import { browserTimeZone, timeZoneChoices } from "@/lib/time-zone";
import { personalHomePath, ministryHomePath } from "@/lib/ministry-landing";
import { preferredLanguages } from "@/i18n/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Artwork, Ic, PixelWheat, Scene, Tick, Tile } from "./scenes";
import { MINISTRY_STEPS, PERSONAL_STEPS, RESEND_SECONDS, goals, ministrySlideScene, ministrySlides, personalGoalIcons, personalGoalIds, personalLandingPath, personalSlides, typeAudience, typeIcons, typeIds, validEmail,
  type PersonalGoalId, type Step, type TypeId } from "@/lib/first-run";
import type { FirstStepPaths } from "@/lib/first-run-paths";
import { draftCall, fallbackPath } from "@/lib/first-run-draft";
import { cn } from "@/lib/utils";
import "./onboarding.css";

type Props = {
  /** `welcome` for a visitor; `profile` for someone already signed in who has not finished their profile (resumed after a closed tab). */
  start: "welcome" | "profile";
  /** The signed-in person's email and name, when resuming. */
  email?: string; name?: string;
  firstSteps: FirstStepPaths;
  /** Where a personal account with no chosen goal goes after setup (a safe source path, else the free Home). */
  home?: string;
  /** Set when the person came from somewhere (a Connect/QR claim, an invitation, an office exit): saving or skipping the profile returns there at once, never into the goal, type or tour steps. */
  returnTo?: string;
};

// Pieces are module-level components: defined inside FirstRun they would be new types on every render and remount the inputs under them.
export function Brand() { const t = useTranslations("Onboarding"); return <div className="ob-brand"><PixelWheat className="ob-logo" />{t("brand")}</div>; }
function Header({ index = 0, total = 0, skip, onBack, noBack = false }: { index?: number; total?: number; skip?: () => void; onBack?: () => void; noBack?: boolean }) {
  const t = useTranslations("Onboarding");
  return <header className="ob-header">
    {noBack ? <span className="ob-back" aria-hidden="true" /> : <Button type="button" variant="ghost" className="ob-back" aria-label={t("back")} onClick={onBack}><ChevronLeft aria-hidden="true" width={23} height={23} strokeWidth={1.7} /></Button>}
    {total ? <div className="ob-dots" role="img" aria-label={t("step", { n: index + 1, total })}>{Array.from({ length: total }, (_, j) => <span key={j} className={cn("ob-dot", index === j ? "ob-on" : j < index && "ob-past")} />)}</div> : <Brand />}
    {skip ? <Button type="button" variant="ghost" className="ob-link" onClick={skip}>{t("skip")}</Button> : <span style={{ width: 30 }} />}
  </header>;
}
export function Heading({ title, lead, eyebrow }: { title: string; lead?: string; eyebrow?: string }) { return <>{eyebrow && <div className="ob-eyebrow">{eyebrow}</div>}<h1>{title}</h1>{lead && <p>{lead}</p>}</>; }
function Option({ label, icon, selected, onClick }: { label: string; icon: Parameters<typeof Ic>[0]["name"]; selected: boolean; onClick: () => void }) {
  return <Button type="button" variant="ghost" className={cn("ob-option", selected && "ob-selected")} aria-pressed={selected} onClick={onClick}><Tile name={icon} /><strong>{label}</strong><span className="ob-radio">{selected && <Check aria-hidden="true" width={14} height={14} strokeWidth={1.7} />}</span></Button>;
}
export function Note({ children, icon = <Lock aria-hidden="true" width={16} height={16} strokeWidth={1.7} /> }: { children: ReactNode; icon?: ReactNode }) { return <div className="ob-note">{icon}<span>{children}</span></div>; }
export function Primary({ children, ...props }: React.ComponentProps<typeof Button>) { return <Button type="button" className="ob-primary" {...props}>{children}</Button>; }
function Problem({ error }: { error: string }) { return error ? <p role="alert" className="ob-alert">{error}</p> : null; }
function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) { return <><label className="ob-label" htmlFor={id}>{label}</label>{children}</>; }

export function FirstRun({ start, email: knownEmail = "", name: knownName = "", firstSteps, home = personalHomePath, returnTo }: Props) {
  const t = useTranslations("Onboarding");
  const [step, setStep] = useState<Step>(start), [history, setHistory] = useState<{ step: Step; slide: number }[]>([]);
  const [work, setWork] = useState(false), [slide, setSlide] = useState(0), [signin, setSignin] = useState(false), [signedIn, setSignedIn] = useState(start === "profile");
  const [email, setEmail] = useState(knownEmail), [code, setCode] = useState(""), [invalid, setInvalid] = useState(false), [resendAt, setResendAt] = useState(0), [now, setNow] = useState(() => Date.now());
  const [name, setName] = useState(knownName), [lang, setLang] = useState<string>(preferredLanguages[0]), [city, setCity] = useState("");
  const [type, setType] = useState<TypeId | null>(null), [org, setOrg] = useState(""), [zone, setZone] = useState("UTC"), [goal, setGoal] = useState<number | null>(null), [personal, setPersonal] = useState<PersonalGoalId | null>(null);
  const [tenant, setTenant] = useState(""), [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [note, setNote] = useState("");
  const emailRef = useRef<HTMLInputElement>(null), codeRef = useRef<HTMLInputElement>(null), verifyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const zones = useMemo(() => timeZoneChoices(zone), [zone]);

  const go = useCallback((to: Step, push = true) => {
    setError(""); setNote("");
    // The browser's own zone is the time zone choice until the person picks another.
    if (to === "org" && zone === "UTC") setZone(browserTimeZone() ?? "UTC");
    if (push) setHistory((list) => [...list, { step, slide }]);
    setStep(to);
    window.scrollTo(0, 0);
  }, [step, slide, zone]);
  const back = useCallback(() => {
    clearTimeout(verifyTimer.current);
    setError(""); setNote("");
    // Signed in already (after the code), Back skips the email and code screens: it returns to the tour, and from the first screen to the Personal / Ministry choice.
    let rest = history;
    while (signedIn && rest.length && (rest[rest.length - 1].step === "email" || rest[rest.length - 1].step === "verify")) rest = rest.slice(0, -1);
    const last = rest[rest.length - 1];
    if (last) { setHistory(rest.slice(0, -1)); setStep(last.step); setSlide(last.slide); } else { setHistory([]); setStep("welcome"); }
  }, [history, signedIn]);

  const slides = work ? ministrySlides : personalSlides;
  const nextTour = useCallback(() => { if (slide < slides.length - 1) setSlide(slide + 1); else go(signedIn ? "profile" : "email"); }, [slide, slides.length, go, signedIn]);
  const tourBack = useCallback(() => { if (slide) setSlide(slide - 1); else back(); }, [slide, back]);
  useEffect(() => {
    if (step !== "tour") return;
    const key = (event: KeyboardEvent) => { if (["INPUT", "SELECT"].includes((event.target as HTMLElement).tagName)) return; if (event.key === "ArrowRight") nextTour(); if (event.key === "ArrowLeft") tourBack(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [step, nextTour, tourBack]);
  useEffect(() => { if (step === "email") emailRef.current?.focus(); if (step === "verify") codeRef.current?.focus(); }, [step]);
  useEffect(() => {
    if (step !== "verify") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step]);
  useEffect(() => () => clearTimeout(verifyTimer.current), []);

  // The email-code sign-in, exactly the one /sign-in uses.
  async function sendCode(fromResend = false) {
    if (busy || !validEmail(email)) return;
    const address = email.trim();
    setBusy(true); setError(""); setNote("");
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email: address, type: "sign-in" });
      if (result.error) { setError(t("email.sendFailed")); return; }
      setEmail(address); setCode(""); setInvalid(false); setResendAt(Date.now() + RESEND_SECONDS * 1000); setNow(Date.now());
      if (fromResend) { setNote(t("verify.resent")); codeRef.current?.focus(); } else go("verify");
    } catch { setError(t("email.connectionFailed")); }
    finally { setBusy(false); }
  }
  async function afterSignIn(existing: boolean) {
    setSignedIn(true); setStep("verified"); setNote("");
    verifyTimer.current = setTimeout(() => {
      if (existing) window.location.replace(signInDestination(new URLSearchParams(window.location.search)));
      else setStep("profile");
    }, 950);
  }
  function codeChanged(value: string) {
    clearTimeout(verifyTimer.current);
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits); setInvalid(false); setNote("");
    if (digits.length === 6) verifyTimer.current = setTimeout(() => void verify(digits), 280);
  }
  async function verify(digits: string) {
    setBusy(true); setError("");
    try {
      const result = await authClient.signIn.emailOtp({ email: email.trim(), otp: digits });
      if (result.error) { setInvalid(true); codeRef.current?.select(); return; }
      // A shared device: other people's offline copies go now (as /sign-in does).
      await forgetOthersAfterSignIn(result.data);
      forgetBibleDataAfterSignIn(result.data);
      // Someone who already has an account (a finished profile or a ministry) is signed in to their normal Home, never asked to set up again.
      let existing = signin;
      if (!existing) {
        const [profile, places] = await Promise.all([fetch("/api/account/profile", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch("/api/workspaces", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
        existing = !profile || profile.onboarding !== "pending" || !Array.isArray(places) || places.length > 0;
        if (!existing && profile?.name && !name) setName(profile.name);
      }
      await afterSignIn(existing);
    } catch { setError(t("email.connectionFailed")); }
    finally { setBusy(false); }
  }

  async function saveProfile(skip: boolean) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/account/onboarding", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(skip ? { action: "skip" } : { action: "save", name: name.trim(), locale: lang, cityRegion: city.trim() || null }) });
      if (!response.ok) { setError(t("profile.saveFailed")); return; }
      if (returnTo) { window.location.replace(returnTo); return; }
      go(work ? "type" : "pgoal");
    } catch { setError(t("profile.saveFailed")); }
    finally { setBusy(false); }
  }
  const finishPersonal = (id: PersonalGoalId | null) => { window.location.replace(id ? personalLandingPath(id, home) : home); };
  async function createMinistry() {
    if (busy || !org.trim()) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/workspaces", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: org.trim(), audience: type ? typeAudience[type] : null, timeZone: zone }) });
      if (!response.ok) { setError(t("plan.createFailed")); return; }
      const created = await response.json() as { tenantId?: string; id?: string };
      const id = created.tenantId ?? created.id;
      if (!id) { setError(t("plan.createFailed")); return; }
      // The ministry now exists: a chosen first step opens its draft screen (name, then the real item as a draft); no goal goes straight to Home.
      if (type && goal !== null) { setTenant(id); setHistory([]); setStep("draft"); window.scrollTo(0, 0); return; }
      window.location.replace(ministryHomePath(id));
    } catch { setError(t("plan.createFailed")); }
    finally { setBusy(false); }
  }

  /** "Save draft": the real item as a draft through its existing create, then Home shows it. Kinds that need more than a name open their real create screen with the name filled in. */
  async function saveDraft() {
    if (busy || !type || goal === null || !draft.trim()) return;
    // A goal with no real create here (none for it yet, or its feature is off for this ministry: no first-step path) goes to Home; nothing is saved.
    const kind = firstSteps[type][goal] === null ? null : goals[type][goal].kind;
    if (!kind) { window.location.replace(ministryHomePath(tenant)); return; }
    const fallback = fallbackPath(kind, draft);
    if (fallback) { window.location.replace(`/workspaces/${tenant}${fallback}`); return; }
    const base = `/api/workspaces/${tenant}`, tail = crypto.randomUUID().slice(0, 4);
    const call = draftCall(kind, draft, { campaignType: goals[type][goal].campaign, key: crypto.randomUUID(), tail });
    if (!call) { window.location.replace(ministryHomePath(tenant)); return; }
    setBusy(true); setError("");
    try {
      const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
      const response = await post(call.path, call.body, call.headers);
      if (!response.ok) { setError(t("draft.saveFailed")); return; }
      const created = await response.json() as { id?: string; contact?: { id?: string }; campaign?: { id?: string }; community?: { id?: string }; item?: { id?: string }; fundraiser?: { id?: string } };
      const id = created.id ?? created.contact?.id ?? created.campaign?.id ?? created.community?.id ?? created.item?.id ?? created.fundraiser?.id;
      if (!id) { setError(t("draft.saveFailed")); return; }
      // A form is made from its template, then given the name.
      if (kind === "form") {
        const loaded = await fetch(`${base}/crm/forms/${id}`, { cache: "no-store" });
        if (!loaded.ok) { setError(t("draft.saveFailed")); return; }
        const { definition } = await loaded.json() as { definition: { revision: number; title?: string } & Record<string, unknown> };
        const saved = await fetch(`${base}/crm/forms/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ definition: { ...definition, title: draft.trim() }, revision: definition.revision }) });
        if (!saved.ok) { setError(t("draft.saveFailed")); return; }
      }
      window.location.replace(`${ministryHomePath(tenant)}?saved=${kind}.${id}`);
    } catch { setError(t("draft.saveFailed")); }
    finally { setBusy(false); }
  }

  const goalLabel = (typeId: TypeId, index: number) => t(`mgoal.goals.${typeId}.${index}`);
  const typeNow: TypeId = type ?? "other";

  let screen: ReactNode, tone = "";
  switch (step) {
    case "welcome":
      screen = <>
        <header className="ob-header"><Brand /><Button type="button" variant="ghost" className="ob-link" onClick={() => { setSignin(true); go("email"); }}>{t("welcome.haveAccount")}</Button></header>
        <Heading title={t("welcome.title")} lead={t("welcome.lead")} />
        <div style={{ height: 7 }} />
        {[false, true].map((x) => <button key={String(x)} type="button" className="ob-choice" onClick={() => { setWork(x); setSlide(0); setSignin(false); go("tour"); }}>
          <div className="ob-hero"><div className="ob-scene"><Artwork work={x} /></div></div>
          <div className="ob-copy"><h2>{x ? t("welcome.ministryTitle") : t("welcome.personalTitle")}</h2>
            {([0, 1, 2] as const).map((i) => <Tick key={i}>{x ? t(`welcome.ministryTicks.${i}`) : t(`welcome.personalTicks.${i}`)}</Tick>)}
            <div className="ob-between"><div className="ob-action">{t("welcome.show")} <ArrowRight aria-hidden="true" width={17} height={17} strokeWidth={1.7} /></div><span className={cn("ob-badge", x && "ob-gold")} style={{ marginTop: 12 }}>{x ? t("welcome.ministryBadge") : t("welcome.personalBadge")}</span></div></div>
        </button>)}
        <div className="ob-preview">{t("welcome.footer")}</div></>;
      break;
    case "tour": {
      tone = "ob-tour";
      const id = work ? ministrySlides[slide] : personalSlides[slide], key = work ? `tour.ministry.${id}` : `tour.personal.${id}`;
      const scene = work ? ministrySlideScene[ministrySlides[slide]] : personalSlides[slide];
      screen = <>
        <Header index={slide} total={slides.length} skip={slide < slides.length - 1 ? () => go(signedIn ? "profile" : "email") : undefined} onBack={tourBack} />
        <div className="ob-stage" key={`${work}-${slide}`}><Scene id={scene} /></div>
        <Heading title={t(`${key}.title`)} lead={t(`${key}.body`)} eyebrow={t(`${key}.eyebrow`)} />
        <footer className="ob-footer"><Primary onClick={nextTour}>{slide === slides.length - 1 ? t("getStarted") : t("next")}</Primary></footer></>;
      break;
    }
    case "email":
      tone = "ob-auth";
      screen = <form onSubmit={(event: FormEvent) => { event.preventDefault(); void sendCode(); }} style={{ display: "flex", flexDirection: "column", flex: 1 }} noValidate>
        <Button type="button" variant="ghost" className="ob-back" aria-label={t("back")} onClick={back}><ChevronLeft aria-hidden="true" width={22} height={22} strokeWidth={1.7} /></Button>
        <div className="ob-authlogo"><PixelWheat /></div>
        <h1>{t("email.title")}</h1><p>{t("email.lead")}</p>
        <div className="ob-authmiddle"><Input ref={emailRef} className="ob-emailinput" type="email" inputMode="email" autoComplete="email" autoCapitalize="off" spellCheck={false} aria-label={t("email.label")} placeholder={t("email.placeholder")}
          value={email} onChange={(event) => { setEmail(event.target.value); }} style={{ fontSize: `${Math.max(16, Math.min(24, 300 / Math.max(1, email.length) * 1.75))}px` }} required /></div>
        <Problem error={error} />
        <div className="ob-authfoot"><Button type="submit" className="ob-primary" disabled={busy || !validEmail(email)}>{t("continue")}</Button><span className="ob-small">{t("email.note")}</span></div></form>;
      break;
    case "verify": {
      tone = "ob-auth";
      const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
      screen = <>
        <div className="ob-authlogo"><PixelWheat /></div>
        <h1>{t("verify.title")}</h1><p>{t("verify.leadBefore")}<br />{t("verify.leadAfter", { email })}</p>
        <div className="ob-authmiddle"><div className="ob-codewrap">
          {Array.from({ length: 6 }, (_, i) => <div key={i} aria-hidden="true" className={cn("ob-codebox", invalid ? "ob-invalid" : i === code.length ? "ob-current" : i < code.length && "ob-filled")}>{code[i] ?? ""}</div>)}
          <Input ref={codeRef} className="ob-codeinput" type="text" inputMode="numeric" autoComplete="one-time-code" aria-label={t("verify.label")} aria-invalid={invalid} value={code} maxLength={6} disabled={busy} onChange={(event) => codeChanged(event.target.value)} />
        </div>
        <div className="ob-error" role="status" style={note ? { color: "var(--ob-green)" } : undefined}>{invalid ? t("verify.invalid") : note || error}</div>
        <Button type="button" className="ob-resend" disabled={busy || wait > 0} onClick={() => void sendCode(true)}>{wait ? t("verify.resendIn", { n: wait }) : t("verify.resend")}</Button></div>
        <div className="ob-authfoot"><Button type="button" variant="ghost" className="ob-plain" onClick={() => { setCode(""); back(); }}>{t("verify.different")}</Button></div></>;
      break;
    }
    case "verified":
      tone = "ob-auth";
      screen = <div className="ob-authmiddle"><div className="ob-verified"><Check aria-hidden="true" width={34} height={34} strokeWidth={1.7} /></div><h1>{t("verified.title")}</h1><p role="status">{signin ? t("verified.backLead") : t("verified.newLead")}</p></div>;
      break;
    case "profile":
      screen = <>
        <Header onBack={back} index={0} total={work ? MINISTRY_STEPS : PERSONAL_STEPS} skip={() => void saveProfile(true)} />
        <Heading title={t("profile.title")} lead={t("profile.lead")} eyebrow={t("profile.eyebrow")} />
        <div className="ob-fields">
          <Field id="ob-name" label={t("profile.name")}><Input id="ob-name" className="ob-field" maxLength={100} placeholder={t("profile.namePlaceholder")} value={name} autoComplete="name" onChange={(event) => setName(event.target.value)} /></Field>
          <Field id="ob-lang" label={t("profile.language")}><div className="ob-select"><NativeSelect id="ob-lang" className="ob-field" value={lang} onChange={(event) => setLang(event.target.value)}>{preferredLanguages.map((code) => <option key={code} value={code}>{t(`languages.${code}`)}</option>)}</NativeSelect></div></Field>
          <Field id="ob-city" label={t("profile.city")}><Input id="ob-city" className="ob-field" maxLength={200} placeholder={t("profile.cityPlaceholder")} value={city} autoComplete="address-level2" onChange={(event) => setCity(event.target.value)} /></Field>
        </div>
        <Note>{t("profile.note")}</Note><Problem error={error} />
        <footer className="ob-footer"><Primary disabled={busy || !name.trim()} onClick={() => void saveProfile(false)}>{t("continue")}</Primary></footer></>;
      break;
    case "pgoal":
      screen = <>
        <Header onBack={back} index={1} total={PERSONAL_STEPS} skip={() => finishPersonal(null)} />
        <Heading title={t("pgoal.title")} lead={t("pgoal.lead")} eyebrow={t("pgoal.eyebrow")} />
        <div className="ob-options">{personalGoalIds.map((id) => <Option key={id} label={t(`pgoal.goals.${id}`)} icon={personalGoalIcons[id]} selected={personal === id} onClick={() => setPersonal(id)} />)}</div>
        <footer className="ob-footer"><Primary disabled={!personal} onClick={() => finishPersonal(personal)}>{t("continue")}</Primary><Button type="button" variant="ghost" className="ob-plain" onClick={() => finishPersonal(null)}>{t("pgoal.own")}</Button></footer></>;
      break;
    case "type":
      screen = <>
        <Header onBack={back} index={1} total={MINISTRY_STEPS} skip={() => { setType(null); setGoal(null); go("org"); }} />
        <Heading title={t("type.title")} lead={t("type.lead")} eyebrow={t("type.eyebrow")} />
        <div className="ob-options">{typeIds.map((id) => <Option key={id} label={t(`type.types.${id}`)} icon={typeIcons[id]} selected={type === id} onClick={() => { if (type !== id) setGoal(null); setType(id); }} />)}</div>
        <footer className="ob-footer"><Primary disabled={!type} onClick={() => go("org")}>{t("continue")}</Primary></footer></>;
      break;
    case "org":
      screen = <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (org.trim()) go("mgoal"); }} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <Header onBack={back} index={2} total={MINISTRY_STEPS} />
        <div className="ob-bigicon"><Ic name={typeIcons[typeNow]} size={30} /></div>
        <Heading title={t("org.title")} lead={t("org.lead")} eyebrow={type ? t(`type.types.${type}`) : t("type.eyebrow")} />
        <div className="ob-fields">
          <Field id="ob-org" label={t("org.name")}><Input id="ob-org" className="ob-field" maxLength={100} placeholder={t("org.namePlaceholder")} value={org} autoComplete="organization" onChange={(event) => setOrg(event.target.value)} /></Field>
          <Field id="ob-zone" label={t("org.zone")}><div className="ob-select"><NativeSelect id="ob-zone" className="ob-field" value={zone} onChange={(event) => setZone(event.target.value)}>{zones.map((id) => <option key={id} value={id}>{id}</option>)}</NativeSelect></div></Field>
        </div>
        <div className="ob-panel"><div className="ob-cr"><Tile name="heart" /><div style={{ flex: 1 }}><b>{t("org.startFree")}</b><br /><small>{t("org.noCard")}</small></div></div></div>
        <Note icon={<Clock aria-hidden="true" width={16} height={16} strokeWidth={1.7} />}>{t("org.note")}</Note>
        <footer className="ob-footer"><Button type="submit" className="ob-primary" disabled={!org.trim()}>{t("continue")}</Button></footer></form>;
      break;
    case "mgoal":
      screen = <>
        <Header onBack={back} index={3} total={MINISTRY_STEPS} skip={() => { setGoal(null); go("plan"); }} />
        <Heading title={t("mgoal.title")} lead={t("mgoal.lead")} eyebrow={org} />
        <div className="ob-options">{goals[typeNow].map((item, i) => <Option key={i} label={goalLabel(typeNow, i)} icon={item.icon} selected={goal === i} onClick={() => setGoal(i)} />)}</div>
        <footer className="ob-footer"><Primary disabled={goal === null} onClick={() => go("plan")}>{t("continue")}</Primary><Button type="button" variant="ghost" className="ob-plain" onClick={() => { setGoal(null); go("plan"); }}>{t("mgoal.home")}</Button></footer></>;
      break;
    case "plan":
      screen = <>
        <Header onBack={back} index={4} total={MINISTRY_STEPS} />
        <Heading title={t("plan.title")} lead={t("plan.lead")} eyebrow={org} />
        <div className="ob-panel"><div className="ob-between"><h2>{t("plan.free")}</h2><span className="ob-badge">{t("plan.noCard")}</span></div>
          <div style={{ margin: "15px 0" }}><span className="ob-number">{t("plan.price")}</span><span style={{ color: "var(--ob-muted)" }}>{t("plan.perMonth")}</span></div><div className="ob-sep" />
          {([0, 1, 2, 3, 4, 5] as const).map((i) => <Tick key={i}>{t(`plan.ticks.${i}`)}</Tick>)}</div>
        {goal !== null && <div className="ob-panel"><div className="ob-cr"><Tile name={goals[typeNow][goal].icon} /><div style={{ flex: 1 }}><b>{t("plan.firstStep")}</b><br /><small>{goalLabel(typeNow, goal)}</small></div></div></div>}
        <Note icon={<UserRound aria-hidden="true" width={16} height={16} strokeWidth={1.7} />}>{t("plan.note")}</Note><Problem error={error} />
        <footer className="ob-footer"><Primary disabled={busy} onClick={() => void createMinistry()}>{t("plan.continueFree")}</Primary>
          <Button type="button" className="ob-secondary" onClick={() => go("plans")}>{t("plan.viewPlans")} <span className="ob-badge ob-gold">{t("plan.soon")}</span></Button></footer></>;
      break;
    case "plans":
      screen = <>
        <Header onBack={back} />
        <Heading title={t("plans.title")} lead={t("plans.lead")} eyebrow={t("plans.eyebrow")} />
        <div className="ob-panel"><div className="ob-between"><h2>{t("plan.free")}</h2><span className="ob-badge">{t("plans.available")}</span></div><p>{t("plans.freeBody")}</p></div>
        <div className="ob-panel"><div className="ob-between"><h2>{t("plans.paid")}</h2><span className="ob-badge ob-gold">{t("plan.soon")}</span></div><p>{t("plans.paidBody")}</p><div className="ob-sep" />
          {([0, 1, 2, 3] as const).map((i) => <Tick key={i}>{t(`plans.ticks.${i}`)}</Tick>)}</div><Problem error={error} />
        <footer className="ob-footer"><Primary disabled={busy} onClick={() => void createMinistry()}>{t("plan.continueFree")}</Primary><Button type="button" variant="ghost" className="ob-plain" onClick={back}>{t("plans.backFree")}</Button></footer></>;
      break;
    case "draft": {
      const index = goal ?? 0, title = t(`draft.titles.${typeNow}.${index}`), project = goals[typeNow][index].kind === "campaign";
      screen = <>
        <header className="ob-header"><Brand /><span className="ob-badge">{t("draft.badge")}</span></header>
        <div className="ob-bigicon"><Ic name={goals[typeNow][index].icon} size={30} /></div>
        <Heading title={title} lead={t("draft.lead")} eyebrow={org} />
        <div className="ob-fields"><Field id="ob-draft" label={t("draft.name")}><Input id="ob-draft" className="ob-field" maxLength={100} placeholder={t("draft.namePlaceholder")} value={draft} onChange={(event) => setDraft(event.target.value)} /></Field></div>
        {project && <div className="ob-panel"><h3>{t("draft.tools")}</h3><div style={{ marginTop: 12 }}>{([0, 1, 2, 3, 4, 5] as const).map((i) => <span key={i} className="ob-tag">{t(`draft.toolList.${i}`)}</span>)}</div></div>}
        <Note>{t("draft.note")}</Note><Problem error={error} />
        <footer className="ob-footer"><Primary disabled={busy || !draft.trim()} onClick={() => void saveDraft()}>{t("draft.save")}</Primary><Button type="button" variant="ghost" className="ob-plain" onClick={() => window.location.replace(ministryHomePath(tenant))}>{t("draft.home")}</Button></footer></>;
      break;
    }
  }
  return <div className="ob" data-onboarding={step}>
    <main id="main-content" tabIndex={-1} className="ob-app" onTouchStart={(event) => { touch.current = { x: event.changedTouches[0].clientX, y: event.changedTouches[0].clientY }; }}
      onTouchEnd={(event) => {
        if (step !== "tour" || !touch.current) return;
        const dx = event.changedTouches[0].clientX - touch.current.x, dy = event.changedTouches[0].clientY - touch.current.y;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) nextTour(); else tourBack(); }
      }}>
      <section className={cn("ob-screen", tone)}>{screen}</section>
    </main>
  </div>;
}
