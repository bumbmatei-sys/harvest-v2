"use client";
/**
 * First-run onboarding (docs/design/reference/onboarding-new/README.md, 23 Dec 2026): Welcome, the tour with real app screens, the email and code (the same
 * sign-in as /sign-in), the profile, and for a ministry its type, first goal, name and plan. The ministry is created at the plan step through the usual route.
 * What was typed stays in this tab's session storage, so Back and a reload keep it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Camera, Check, ChevronLeft, ChevronRight, Church, Globe, UserRound } from "lucide-react";

import { authClient } from "@/lib/auth-client";
import { forgetOthersAfterSignIn } from "@/lib/offline-files";
import { forgetBibleDataAfterSignIn } from "@/lib/bible/device-store";
import { signInDestination } from "@/lib/sign-in-destination";
import { browserTimeZone } from "@/lib/time-zone";
import { personalHomePath, ministryHomePath } from "@/lib/ministry-landing";
import { suggestHandle } from "@/lib/link-in-bio";
import { planCatalog, planLimit, type PlanId } from "@/lib/plan-catalog";
import { uploadCatalogFile } from "@/components/catalog/catalog-file-picker";
import { useRequest } from "@/hooks/use-request";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {goalIds, ministrySlides, ministrySteps, personalSlides, RESEND_SECONDS, typeAudience, typeIds, validEmail, type GoalId, type Step, type TypeId, goalPictures, personalPictures, tourPictures, typePictures } from "@/lib/first-run";
import { cn } from "@/lib/utils";
import { firstRunKey } from "@/lib/first-run-storage";
import { StepPicture, type Picture } from "./step-picture";
import { goalTiles, tileIcon, typeTiles, type ArtIcon } from "./art";
import "./onboarding.css";

type Props = {
  /** `welcome` for a visitor; `profile` for someone already signed in who has not finished their profile. */
  start: "welcome" | "profile" | "ministry";
  /** The signed-in person: what the tab keeps is theirs alone. */ userId?: string;
  email?: string; name?: string;
  /** Where a personal account goes after setup (a safe source path, else the free Home). */
  home?: string;
  /** Set when the person came from somewhere (a QR claim, an invitation): saving or skipping the profile returns there at once, never into the ministry steps. */
  returnTo?: string;
};

const paidPlans = ["starter", "pro", "organization"] as const;
/** The Welcome drawings, rendered from the approved design pages (public/onboarding). */
const drawing = (name: string) => ({ light: `/onboarding/${name}-light.webp`, dark: `/onboarding/${name}-dark.webp` });
type Kept = { step: Step; work: boolean; slide: number; email: string; name: string; city: string; type: TypeId | null; goal: GoalId | null; org: string; handle: string | null };

// Module-level pieces: defined inside FirstRun they would be new types on every render and remount the inputs under them.
function Top({ back, dot, dots, skip }: { back?: () => void; dot?: number; dots?: number; skip?: () => void }) {
  const t = useTranslations("Onboarding");
  return <header className="ob-top">
    {back ? <Button type="button" variant="ghost" size="icon" className="ob-round" aria-label={t("back")} onClick={back}><ChevronLeft aria-hidden="true" /></Button> : <span className="size-11" />}
    {dots ? <div className="ob-dots" role="img" aria-label={t("step", { n: dot! + 1, total: dots })}>{Array.from({ length: dots }, (_, i) => <span key={i} data-on={i === dot || undefined} data-past={i < dot! || undefined} />)}</div> : <span />}
    {skip ? <Button type="button" variant="ghost" className="ob-skip" onClick={skip}>{t("skip")}</Button> : <span className="size-11" />}
  </header>;
}
function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) { return <div className="ob-field"><label htmlFor={id}>{label}</label>{children}</div>; }
/** Arrow keys move and choose within one set, as in any radio group. */
function onArrows(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')], at = choices.indexOf(event.target as HTMLButtonElement);
  if (at < 0) return;
  event.preventDefault();
  const next = choices[(at + step + choices.length) % choices.length]!;
  next.focus(); next.click();
}
function Choice({ tile: [, icon, color], label, selected, onSelect, tabStop }: { tile: readonly [string, ArtIcon, string]; label: string; selected: boolean; onSelect: () => void; tabStop: boolean }) {
  return <button type="button" role="radio" aria-checked={selected} tabIndex={tabStop ? 0 : -1} className="ob-choice" onClick={onSelect}><span className="ob-tile" style={{ background: color }}><svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: tileIcon(icon) }} /></span><span>{label}</span></button>;
}
const Main = ({ children, ...props }: React.ComponentProps<typeof Button>) => <Button type="submit" className="ob-main" {...props}>{children}</Button>;
const Problem = ({ error }: { error: string }) => error ? <p role="alert" className="ob-alert">{error}</p> : null;
/** Storage can be full or blocked: the first run then simply starts over after a reload. */
const keepInTab = (value: object | null) => { try { if (value) sessionStorage.setItem(firstRunKey, JSON.stringify(value)); else sessionStorage.removeItem(firstRunKey); } catch { /* blocked storage */ } };
const ministryAnswers: readonly Step[] = ["type", "goal", "name", "plan"];
const initials = (value: string) => value.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? "").join("");

export function FirstRun({ start, userId, email: knownEmail = "", name: knownName = "", home = personalHomePath, returnTo }: Props) {
  const t = useTranslations("Onboarding"), plans = useTranslations("Plans"), request = useRequest();
  const [kept, setKept] = useState<Kept>({ step: start === "welcome" ? "welcome" : "profile", work: false, slide: 0, email: knownEmail, name: knownName, city: "", type: null, goal: null, org: "", handle: null });
  const { step, work, slide, email, name, city, type, goal, org } = kept;
  const keep = useCallback((change: Partial<Kept>) => setKept((current) => ({ ...current, ...change })), []);
  const [ready, setReady] = useState(false), [signedIn, setSignedIn] = useState(start !== "welcome");
  // Whose typed text this is, once someone is signed in.
  const owner = useRef(userId ?? null);
  const [code, setCode] = useState(""), [invalid, setInvalid] = useState(false), [resendAt, setResendAt] = useState(0), [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [logo, setLogo] = useState<File | null>(null), [plan, setPlan] = useState<PlanId | null>(null);
  const [address, setAddress] = useState<{ open: boolean; available: boolean; handle: string } | null>(null);
  const logoUrl = useMemo(() => logo ? URL.createObjectURL(logo) : "", [logo]);
  useEffect(() => () => { if (logoUrl) URL.revokeObjectURL(logoUrl); }, [logoUrl]);
  const sending = useRef(false), codeRef = useRef<HTMLInputElement>(null);
  const handle = kept.handle ?? suggestHandle(org);

  // Resume what this tab had. A signed-in visitor never goes back before the profile; a signed-out one never starts past the code.
  useEffect(() => {
    let saved: Partial<Kept> & { owner?: string | null } = {};
    try { saved = JSON.parse(sessionStorage.getItem(firstRunKey) ?? "{}") as typeof saved; } catch { /* A broken value starts over. */ }
    // Another person's answers (or anyone's, for a visitor who is not signed in) are dropped, never shown.
    if (saved.owner && saved.owner !== (userId ?? null)) { saved = {}; keepInTab(null); }
    // The profile is saved and the ministry is not made yet: only this person's own unfinished answers bring them back.
    // Back on the profile (already saved) and then a reload goes on at the first question.
    if (start === "ministry" && !(saved.owner === userId && saved.work && (saved.step === "profile" || ministryAnswers.includes(saved.step!)))) { keepInTab(null); window.location.replace(home); return; }
    if (start === "ministry" && saved.step === "profile") saved.step = "type";
    delete saved.owner;
    const before = ["welcome", "tour", "email", "verify"].includes(saved.step ?? "welcome");
    const step = start !== "welcome" ? (before ? "profile" : saved.step) : (before ? (saved.step === "verify" ? "email" : saved.step) : "welcome");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- session storage exists only in the browser, after the first paint.
    setKept((current) => ({ ...current, ...saved, step: step ?? current.step, email: saved.email || current.email, name: saved.name || current.name }));
    setReady(true);
  }, [start, userId, home]);
  useEffect(() => { if (ready) keepInTab({ ...kept, owner: owner.current }); }, [ready, kept]);

  // The browser's or phone's Back is the round arrow: each step is one history entry.
  const fromHistory = useRef(false), shown = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    const here = `${step}:${slide}`;
    if (shown.current === here) return;
    const first = shown.current === null, passed = shown.current?.startsWith("verify") && step === "profile";
    shown.current = here;
    const state = { ...(window.history.state as object | null), ob: { step, slide } };
    if (fromHistory.current) fromHistory.current = false;
    else if (first || passed) window.history.replaceState(state, "");
    else window.history.pushState(state, "");
    if (!first) requestAnimationFrame(() => { if (step !== "verify") document.querySelector<HTMLElement>("[data-onboarding] h1")?.focus(); });
  }, [ready, step, slide]);
  useEffect(() => {
    const back = (event: PopStateEvent) => {
      const to = (event.state as { ob?: { step: Step; slide: number } } | null)?.ob;
      if (!to) return;
      // A signed-in person never goes back before their profile.
      const next = signedIn && ["welcome", "email", "verify"].includes(to.step) ? { step: "profile" as const } : { step: to.step, slide: to.slide };
      const here = `${next.step}:${next.slide ?? slide}`;
      // Held on the same step: put its entry back, so that the next step is added after it and Back finds it.
      if (here === shown.current) window.history.pushState({ ...(window.history.state as object | null), ob: { step: next.step, slide } }, "");
      else fromHistory.current = true;
      keep(next);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [signedIn, keep, slide]);
  useEffect(() => { if (invalid && !busy) { codeRef.current?.focus(); codeRef.current?.select(); } }, [invalid, busy]);
  const planRow = useRef<HTMLButtonElement | null>(null);

  const go = useCallback((to: Step) => { setError(""); keep({ step: to }); window.scrollTo(0, 0); }, [keep]);
  const slides = work ? ministrySlides : personalSlides;
  const nextTour = () => { if (slide < slides.length - 1) keep({ slide: slide + 1 }); else go(signedIn ? "profile" : "email"); };

  useEffect(() => {
    if (step !== "verify") return;
    codeRef.current?.focus();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step]);
  // Is the address free? Asked a moment after typing stops.
  useEffect(() => {
    if (step !== "name") return;
    let live = true;
    const timer = setTimeout(() => {
      void request<{ open: boolean; available: boolean }>(`/api/account/ministry-address?handle=${encodeURIComponent(handle)}`, { method: "GET" })
        .then((result) => {
          // Where the ministry page is switched off there is no address to ask for.
          if (live) setAddress(result.ok ? { ...result.data, handle } : result.status === 404 ? { open: false, available: false, handle } : null);
        });
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [step, handle, request]);

  async function sendCode(resend = false) {
    if (sending.current || !validEmail(email)) return;
    sending.current = true; setBusy(true); setError("");
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: "sign-in" });
      if (result.error) { setError(t("email.sendFailed")); return; }
      setCode(""); setInvalid(false); setResendAt(Date.now() + RESEND_SECONDS * 1000); setNow(Date.now());
      if (!resend) go("verify");
    } catch { setError(t("email.connectionFailed")); }
    finally { sending.current = false; setBusy(false); }
  }
  async function verify(digits: string) {
    if (sending.current) return;
    sending.current = true; setBusy(true); setError("");
    try {
      const result = await authClient.signIn.emailOtp({ email: email.trim(), otp: digits });
      if (result.error) { setInvalid(true); return; }
      const signedInAs = result.data.user.id;
      await Promise.all([forgetOthersAfterSignIn(signedInAs), forgetBibleDataAfterSignIn(signedInAs)]);
      owner.current = signedInAs;
      setSignedIn(true);
      // Only someone who has not finished their profile and has no ministry goes on (the rule of /welcome). Anyone else, and anyone whose account could not
      // be read, goes where signing in always takes them: the step is never shown on a guess.
      const read = <T,>(url: string) => fetch(url, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<T> : null).catch(() => null);
      const [profile, ministries] = await Promise.all([read<{ onboarding?: string; name?: string }>("/api/account/profile"), read<unknown[]>("/api/workspaces")]);
      if (profile?.onboarding !== "pending" || !ministries || ministries.length > 0) { keepInTab(null); window.location.replace(signInDestination(new URLSearchParams(window.location.search))); return; }
      if (profile.name && !name) keep({ name: profile.name });
      go("profile");
    } catch { setError(t("email.connectionFailed")); }
    finally { sending.current = false; setBusy(false); }
  }
  function codeChanged(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits); setInvalid(false);
    if (digits.length === 6) void verify(digits);
  }

  async function saveProfile(skip: boolean) {
    if (sending.current) return;
    sending.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/account/onboarding", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(skip ? { action: "skip" } : { action: "save", name: name.trim(), cityRegion: city.trim() || null }) });
      if (!response.ok) { setError(t("profile.saveFailed")); return; }
      if (returnTo) { keepInTab(null); window.location.replace(returnTo); return; }
      // A reload from here on must come back to these questions, so the address is the welcome's.
      if (work) { if (window.location.pathname !== "/welcome") window.history.replaceState(window.history.state, "", "/welcome"); go("type"); } else { keepInTab(null); window.location.replace(home); }
    } catch { setError(t("profile.saveFailed")); }
    finally { sending.current = false; setBusy(false); }
  }

  /** The person's own ministry of this name, when the answer to "create" was lost: it was made, so the run goes on with it. */
  async function ownMinistry() {
    const response = await fetch("/api/workspaces", { cache: "no-store" }).catch(() => null);
    const list = response?.ok ? await response.json() as { tenantId: string; role: string; name: string }[] : [];
    return list.find((ministry) => ministry.role === "owner" && ministry.name === org.trim())?.tenantId ?? null;
  }

  /** Creates the ministry once, then adds what can fail without losing it: its address and logo. What was not saved is said on its Home. */
  async function createMinistry() {
    if (sending.current || !org.trim()) return;
    sending.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/workspaces", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: org.trim(), audience: type ? typeAudience[type] : null, timeZone: browserTimeZone() ?? "UTC" }) }).catch(() => null);
      const created = response?.ok ? await response.json().catch(() => null) as { tenantId?: string } | null : null;
      const tenant = created?.tenantId ?? await ownMinistry();
      if (!tenant) { setError(t("plan.createFailed")); sending.current = false; setBusy(false); return; }
      let missed = false;
      // An address known to be taken is not asked for; where the answer is unknown (a busy minute) it is tried and reported.
      const taken = address?.handle === handle && address.open && !address.available;
      if (handle && address?.open !== false && !taken) missed = !(await request(`/api/workspaces/${tenant}/link-in-bio`, { method: "PUT", body: { version: 0, handle } })).ok;
      if (logo) {
        const file = await uploadCatalogFile(request, tenant, logo, { accept: ["image/jpeg", "image/png", "image/webp"], publicPicture: true, onStage: () => undefined, onProgress: () => undefined });
        missed = !(file.ok && (await request(`/api/workspaces/${tenant}/profile`, { method: "PUT", body: { version: 0, fields: { logo: { value: file.id, visibility: "public" } } } })).ok) || missed;
      }
      keepInTab(null);
      window.location.replace(missed ? `${ministryHomePath(tenant)}?setup=missed` : ministryHomePath(tenant));
    } catch { setError(t("plan.createFailed")); sending.current = false; setBusy(false); }
  }

  const dots = (at: typeof ministrySteps[number]) => work ? { dot: ministrySteps.indexOf(at), dots: ministrySteps.length } : {};
  const lines = (id: PlanId) => {
    const limit = (meter: Parameters<typeof planLimit>[1]) => planLimit(id, meter);
    const count = (meter: Parameters<typeof planLimit>[1]) => Number(limit(meter));
    if (id === "free") return [t("plan.freePeople", { people: count("contacts"), tasks: count("tasks") }), t("plan.freeOne"), t("plan.freeGiving")];
    // Each plan's lines as the drawing words them, with the figures from the plan catalog; a line whose feature is not there is left out.
    const social = t("plan.social", { accounts: count("socialAccounts"), automations: count("automations") });
    if (id === "starter") return [...limit("contacts") === "unlimited" ? [t("plan.unlimited")] : [], t("plan.outreach"), ...planCatalog[id].features.websiteBuilder ? [t("plan.website")] : []];
    if (id === "pro") return [...planCatalog[id].features.customRoles ? [t("plan.rolesAdmins", { count: count("seats") })] : [], ...limit("activeEvents") === "unlimited" ? [t("plan.unlimitedContent")] : [], social];
    return [...planCatalog[id].features.multiCampus ? [t("plan.campusAdmins", { count: count("seats") })] : [], social];
  };

  let screen: ReactNode, picture: Picture | null = null;
  switch (step) {
    case "welcome":
      screen = <>
        <header className="ob-brand"><b>{t("brand")}</b><Button type="button" variant="ghost" className="ob-skip" onClick={() => go("email")}>{t("welcome.signIn")}</Button></header>
        <div className="ob-ask"><h1 tabIndex={-1}>{t("welcome.title")}</h1><p>{t("welcome.lead")}</p></div>
        <div className="ob-pair">{[false, true].map((ministry) => <button key={String(ministry)} type="button" className="ob-card ob-welcome" onClick={() => { keep({ work: ministry, slide: 0 }); go("tour"); }}>
          {(["light", "dark"] as const).map((mode) => <picture key={mode} className={mode === "light" ? "dark:hidden" : "hidden dark:block"}>
            <source media="(min-width: 1024px)" srcSet={drawing(ministry ? "welcome-wide-ministry" : "welcome-wide-me")[mode]} />
            <img alt="" width={700} height={455} src={drawing(ministry ? "welcome-ministry" : "welcome-me")[mode]} />
          </picture>)}
          <span><span><b>{t(ministry ? "welcome.ministryTitle" : "welcome.personalTitle")}</b><small>{t(ministry ? "welcome.ministryLead" : "welcome.personalLead")}</small></span>
            <span className="ob-go" aria-hidden="true"><ChevronRight /></span></span>
        </button>)}</div>
      </>;
      break;
    case "tour": {
      const id = slides[Math.min(slide, slides.length - 1)], key = `tour.${work ? "ministry" : "personal"}.${id}`;
      picture = work ? { tour: tourPictures[id as keyof typeof tourPictures] } : { personal: personalPictures[id as keyof typeof personalPictures] };
      screen = <>
        <Top back={() => slide ? keep({ slide: slide - 1 }) : go("welcome")} dot={slide} dots={slides.length} skip={() => go(signedIn ? "profile" : "email")} />
        <div className="ob-copy"><h1 tabIndex={-1}>{t(`${key}.title`)}</h1><p>{t(`${key}.body`)}</p><Main type="button" onClick={nextTour}>{t(slide < slides.length - 1 ? "next" : "getStarted")}</Main></div></>;
      break;
    }
    case "email":
      screen = <form className="ob-form" noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); void sendCode(); }}>
        <Top back={() => go("welcome")} />
        <h1 tabIndex={-1}>{t("email.title")}</h1><p>{t("email.lead")}</p>
        <Field id="ob-email" label={t("email.label")}><Input id="ob-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="off" spellCheck={false} autoFocus value={email} onChange={(event) => keep({ email: event.target.value })} /></Field>
        <Problem error={error} />
        <div className="ob-foot"><Main disabled={busy || !validEmail(email)}>{t("continue")}</Main></div></form>;
      break;
    case "verify": {
      const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
      screen = <>
        <Top back={() => go("email")} />
        <h1 tabIndex={-1}>{t("verify.title")}</h1><p>{t("verify.lead", { email })}</p>
        <div className="ob-code">
          {Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true" data-current={i === code.length || undefined} data-invalid={invalid || undefined}>{code[i] ?? ""}</span>)}
          <Input ref={codeRef} inputMode="numeric" autoComplete="one-time-code" aria-label={t("verify.label")} aria-invalid={invalid} value={code} maxLength={6} disabled={busy} onChange={(event) => codeChanged(event.target.value)} />
        </div>
        <Problem error={invalid ? t("verify.invalid") : error} />
        <div className="ob-links"><Button type="button" variant="ghost" className="ob-skip" disabled={busy || wait > 0} onClick={() => void sendCode(true)}>{wait ? t("verify.resendIn", { n: wait }) : t("verify.resend")}</Button>
          <Button type="button" variant="link" className="min-h-11 px-0" onClick={() => go("email")}>{t("verify.different")}</Button></div></>;
      break;
    }
    case "profile":
      screen = <form className="ob-form" onSubmit={(event: FormEvent) => { event.preventDefault(); void saveProfile(false); }}>
        <Top dot={0} dots={work ? ministrySteps.length : undefined} skip={() => void saveProfile(true)} />
        <h1 tabIndex={-1}>{t("profile.title")}</h1>
        <span className="ob-avatar" data-empty={!initials(name) || undefined} aria-hidden="true">{initials(name) || <UserRound />}</span>
        <Field id="ob-name" label={t("profile.name")}><Input id="ob-name" maxLength={100} value={name} autoComplete="name" onChange={(event) => keep({ name: event.target.value })} /></Field>
        <Field id="ob-city" label={t("profile.city")}><Input id="ob-city" maxLength={200} value={city} autoComplete="address-level2" onChange={(event) => keep({ city: event.target.value })} /></Field>
        <Problem error={error} />
        <div className="ob-foot"><Main disabled={busy || !name.trim()}>{t("continue")}</Main></div></form>;
      break;
    case "type":
      picture = { choice: typePictures[type ?? "church"] };
      screen = <>
        <Top back={() => go("profile")} {...dots("type")} skip={() => { keep({ type: null }); go("goal"); }} />
        <div className="ob-copy"><h1 id="ob-type" tabIndex={-1}>{t("type.title")}</h1>
          <div className="ob-grid" role="radiogroup" aria-labelledby="ob-type" onKeyDown={onArrows}>{typeIds.map((id, index) => <Choice key={id} tile={typeTiles[index]} tabStop={type ? type === id : index === 0} label={t(`type.types.${id}`)} selected={type === id} onSelect={() => keep({ type: id })} />)}</div>
          <Main type="button" disabled={!type} onClick={() => go("goal")}>{t("continue")}</Main></div></>;
      break;
    case "goal":
      picture = { choice: goalPictures[goal ?? "connect"] };
      screen = <>
        <Top back={() => go("type")} {...dots("goal")} skip={() => { keep({ goal: null }); go("name"); }} />
        <div className="ob-copy"><h1 id="ob-goal" tabIndex={-1}>{t("goal.title")}</h1>
          <div className="ob-list" role="radiogroup" aria-labelledby="ob-goal" onKeyDown={onArrows}>{goalIds.map((id, index) => <Choice key={id} tile={goalTiles[index]} tabStop={goal ? goal === id : index === 0} label={t(`goal.goals.${id}`)} selected={goal === id} onSelect={() => keep({ goal: id })} />)}</div>
          <Main type="button" disabled={!goal} onClick={() => go("name")}>{t("continue")}</Main></div></>;
      break;
    case "name": {
      const checked = address && address.handle === handle ? address : null;
      screen = <form className="ob-form" onSubmit={(event: FormEvent) => { event.preventDefault(); go("plan"); }}>
        <Top back={() => go("goal")} {...dots("name")} />
        <h1 tabIndex={-1}>{t("name.title")}</h1>
        <label className="ob-avatar ob-logo" data-empty={(!logoUrl && !initials(org)) || undefined}>{logoUrl
            // eslint-disable-next-line @next/next/no-img-element -- a local preview of the picture just chosen, not yet uploaded.
            ? <img className="ob-preview" src={logoUrl} alt="" />
            : <span aria-hidden="true">{initials(org) || <Church />}</span>}<span className="ob-camera"><Camera aria-hidden="true" /></span>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={t("name.logo")} onChange={(event) => setLogo(event.target.files?.[0] ?? null)} /></label>
        <Field id="ob-org" label={t("name.name")}><Input id="ob-org" maxLength={100} value={org} autoComplete="organization" onChange={(event) => keep({ org: event.target.value })} /></Field>
        {address?.open !== false && <Field id="ob-handle" label={t("name.address")}><span className="ob-address">
          <span className="ob-tile ob-globe" aria-hidden="true"><Globe /></span>
          <span className="ob-address-text"><span className="ob-address-line"><span aria-hidden="true">{t("name.at")}</span><Input id="ob-handle" maxLength={30} autoCapitalize="off" spellCheck={false} value={handle} onChange={(event) => keep({ handle: event.target.value.toLowerCase() })} /></span>
            <span className={cn("ob-small", checked && (checked.available ? "ob-ok" : "ob-warn"))} role="status">{!handle || !checked ? "" : checked.available ? t("name.free") : t("name.taken")}</span></span>
          {handle && checked?.available && <Check aria-hidden="true" className="ob-ok-mark" />}
        </span></Field>}
        <div className="ob-foot"><Main disabled={!org.trim() || Boolean(handle) && address?.open === true && !(checked?.available)}>{t("continue")}</Main></div></form>;
      break;
    }
    case "plan":
      screen = <>
        <Top back={() => go("name")} {...dots("plan")} />
        <h1 tabIndex={-1}>{t("plan.title")}</h1><p className="ob-plan-lead">{t("plan.lead")}</p>
        <div className="ob-card ob-free"><span className="ob-plan-head"><b>{plans("names.free")}</b><span className="ob-dot" aria-hidden="true" /></span><small>{t("plan.freeFor")}</small><ul>{lines("free").map((line) => <li key={line}><Check aria-hidden="true" />{line}</li>)}</ul></div>
        <div className="ob-card ob-plans">{paidPlans.map((id) => <button key={id} type="button" onClick={(event) => { planRow.current = event.currentTarget; setPlan(id); }}>
          <span><b>{plans(`names.${id}`)}</b><small>{t(`plan.for.${id}`)}</small></span><em>{plans("comingSoon")}</em><ChevronRight aria-hidden="true" /></button>)}</div>
        {/* A computer shows the four plans side by side, each with its lines. */}
        <ul className="ob-plan-grid">{(["free", ...paidPlans] as const).map((id) => <li key={id} className={cn("ob-card", id === "free" && "ob-free")}>
          <span className="ob-plan-head"><b>{plans(`names.${id}`)}</b>{id === "free" ? <span className="ob-dot" aria-hidden="true" /> : <em>{plans("comingSoon")}</em>}</span>
          <small>{id === "free" ? t("plan.freeFor") : t(`plan.for.${id}`)}</small><ul>{lines(id).map((line) => <li key={line}><Check aria-hidden="true" />{line}</li>)}</ul></li>)}</ul>
        <p className="ob-small ob-later">{t("plan.later")}</p>
        <Problem error={error} />
        <div className="ob-foot"><Main type="button" disabled={busy} onClick={() => void createMinistry()}>{t("plan.start")}</Main></div>
        <PhoneSheet open={plan !== null} onOpenChange={(open) => { if (!open) { setPlan(null); requestAnimationFrame(() => planRow.current?.focus()); } }}>
          {plan && <PhoneSheetContent fit title={plans(`names.${plan}`)} closeLabel={t("plan.close")} className="mx-auto max-w-md">
            <p className="ob-badge">{plans("comingSoon")}</p><ul className="ob-ticks">{lines(plan).map((line) => <li key={line}><Check aria-hidden="true" />{line}</li>)}</ul>
          </PhoneSheetContent>}
        </PhoneSheet></>;
      break;
  }

  if (start === "ministry" && !ready) return null;
  return <div className="ob" data-onboarding={step} data-ready={ready || undefined}>
    <main id="main-content" tabIndex={-1} className="ob-app">
      <section className={cn("ob-screen", picture && "ob-pictured")} key={step}>
        {picture && <div className="ob-picture"><StepPicture picture={picture} /></div>}
        {screen}
      </section>
    </main>
  </div>;
}

