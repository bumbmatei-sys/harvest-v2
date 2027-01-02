"use client";
/**
 * First-run onboarding (docs/design/reference/onboarding-new/README.md, 23 Dec 2026): Welcome, the tour with real app screens, the email and code (the same
 * sign-in as /sign-in), the profile, and for a ministry its type, first goal, name and plan. The ministry is created at the plan step through the usual route.
 * What was typed stays in this tab's session storage, so Back and a reload keep it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Camera, Check, ChevronLeft, ChevronRight, Church, Globe } from "lucide-react";

import { refreshMyPhoto } from "@/hooks/use-my-photo";
import { authClient } from "@/lib/auth-client";
import { forgetOthersAfterSignIn } from "@/lib/offline-files";
import { forgetBibleDataAfterSignIn } from "@/lib/bible/device-store";
import { signInDestination } from "@/lib/sign-in-destination";
import { browserTimeZone } from "@/lib/time-zone";
import { personalHomePath, ministryHomePath } from "@/lib/ministry-landing";
import { suggestHandle } from "@/lib/link-in-bio";
import { prepareMedia, pictureSourceMaxBytes, publicPicturePolicy } from "@/lib/media-upload";
import { uploadCatalogFile } from "@/lib/stored-upload";
import { useRequest } from "@/hooks/use-request";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {goalIds, ministrySlides, ministrySteps, personalSlides, RESEND_SECONDS, typeAudience, typeIds, validEmail, type GoalId, type Step, type TypeId, goalPictures, personalPictures, tourPictures, typePictures } from "@/lib/first-run";
import { cn } from "@/lib/utils";
import { firstRunKey, forgetTypedEmail, keepTypedEmail, typedEmail } from "@/lib/first-run-storage";
import { PlanCards } from "./plan-step";
import { SignInSteps } from "@/components/sign-in/sign-in-steps";
import { requestError } from "@/i18n/errors";
import { useSignInLimit } from "@/components/sign-in/use-sign-in-limit";
import { LegalSignUpLine } from "@/components/legal/legal-sign-up-line";
import type { BillingInterval } from "@/lib/plan-catalog";
import { resumeSteps, type Resume, type WishPlan } from "@/lib/onboarding-store";
import { StepPicture, type Picture } from "./step-picture";
import { ImageSlot } from "@/components/image-slot";
import { encodeProfilePhoto, PhotoEncodeError, photoFailure } from "@/lib/photo-encode";
import { useStepSwipe } from "./use-step-swipe";
import { goalTiles, tileIcon, typeTiles, type ArtIcon } from "./art";
import "./onboarding.css";
import { initials } from "@/lib/initials";

type Props = {
  /** `welcome` for a visitor; `profile` for someone already signed in who has not finished their profile. */
  start: "welcome" | "profile" | "ministry";
  /** The signed-in person: what the tab keeps is theirs alone. */ userId?: string;
  /** The ministry answers left halfway, from any device. */ resume?: Resume;
  email?: string; name?: string;
  /** Their own picture, when they have one already. */ image?: string | null;
  /** Where a personal account goes after setup (a safe source path, else the free Home). */
  home?: string;
  /** Set when the person came from somewhere (a QR claim, an invitation): saving or skipping the profile returns there at once, never into the ministry steps. */
  returnTo?: string;
};

/** The Welcome drawings, rendered from the approved design pages (public/onboarding). */
/** No answer, or a failure on the server's side: worth doing the same again. */
const serverFailed = (error: { status?: number }) => !error.status || error.status >= 500;
const drawing = (name: string) => ({ light: `/onboarding/${name}-light.webp`, dark: `/onboarding/${name}-dark.webp` });
type Kept = { step: Step; work: boolean; slide: number; email: string; name: string; city: string; type: TypeId | null; goal: GoalId | null; org: string; handle: string | null; wish?: WishPlan; interval?: BillingInterval };

// Module-level pieces: defined inside FirstRun they would be new types on every render and remount the inputs under them.
function Top({ back, dot, dots, skip }: { back?: () => void; dot?: number; dots?: number; skip?: () => void }) {
  const t = useTranslations("Onboarding");
  return <header className="ob-top">
    {back ? <Button type="button" variant="ghost" size="icon" className="ob-round" aria-label={t("back")} onClick={back} data-swipe-back=""><ChevronLeft aria-hidden="true" /></Button> : <span className="size-11" />}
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
/** What is kept while nobody is signed in: the place in the screens, never what was typed, which the next visitor in this tab would be offered. */
const withoutTyped = <T extends { email?: string; name?: string }>(value: T): T => { const rest = { ...value }; delete rest.email; delete rest.name; return rest; };
const ministryAnswers: readonly Step[] = ["type", "goal", "name", "plan"];
const isResumeStep = (step: Step): step is Resume["step"] => (resumeSteps as readonly string[]).includes(step);
/** Evangelist and missionary share one stored type; it resumes as the evangelist card. */
const typeOfAudience = (audience: Resume["audience"]) => typeIds.find((id) => audience !== null && typeAudience[id] === audience) ?? null;

export function FirstRun({ start, userId, email: knownEmail = "", name: knownName = "", image: knownImage = null, home = personalHomePath, returnTo, resume }: Props) {
  const t = useTranslations("Onboarding"), pictureProblems = useTranslations("Uploads.problems"), request = useRequest(), limit = useSignInLimit();
  const [kept, setKept] = useState<Kept>({ step: start === "welcome" ? "welcome" : "profile", work: false, slide: 0, email: knownEmail, name: knownName, city: "", type: null, goal: null, org: "", handle: null });
  const { step, work, slide, email, name, city, type, goal, org } = kept;
  const keep = useCallback((change: Partial<Kept>) => setKept((current) => ({ ...current, ...change })), []);
  const [ready, setReady] = useState(false), [signedIn, setSignedIn] = useState(start !== "welcome");
  // Whose typed text this is, once someone is signed in.
  const owner = useRef(userId ?? null);
  const [code, setCode] = useState(""), [invalid, setInvalid] = useState(false), [resendAt, setResendAt] = useState(0);
  // What the code step's "Try again" does after the server could not be reached: the same check, or asking for the new code.
  const [retry, setRetry] = useState<"check" | "send" | null>(null);
  const [fromInbox, setFromInbox] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [logo, setLogo] = useState<File | null>(null), [logoProblem, setLogoProblem] = useState("");
  const [address, setAddress] = useState<{ open: boolean; available: boolean; handle: string } | null>(null);
  const [photo, setPhoto] = useState(knownImage);
  /** A picture still on its way: Continue waits for it, so that leaving the page does not cut it off. */
  const sendingPhoto = useRef<Promise<unknown>>(Promise.resolve());
  const logoUrl = useMemo(() => logo ? URL.createObjectURL(logo) : "", [logo]);
  useEffect(() => () => { if (logoUrl) URL.revokeObjectURL(logoUrl); }, [logoUrl]);
  const sending = useRef(false);
  const handle = kept.handle ?? suggestHandle(org);

  // Resume what this tab had. A signed-in visitor never goes back before the profile; a signed-out one never starts past the code.
  useEffect(() => {
    let saved: Partial<Kept> & { owner?: string | null } = {};
    try { saved = JSON.parse(sessionStorage.getItem(firstRunKey) ?? "{}") as typeof saved; } catch { /* A broken value starts over. */ }
    // Another person's answers (or anyone's, for a visitor who is not signed in) are dropped, never shown.
    if (saved.owner && saved.owner !== (userId ?? null)) { saved = {}; keepInTab(null); }
    // The profile is saved and the ministry is not made yet: only this person's own unfinished answers bring them back.
    // Back on the profile (already saved) and then a reload goes on at the first question.
    if (start === "ministry" && !(saved.owner === userId && saved.work && (saved.step === "profile" || ministryAnswers.includes(saved.step!)))) {
      // Nothing of this person's in this tab: go on where the stored answers stop, else there is nothing to finish.
      if (!resume) { keepInTab(null); window.location.replace(home); return; }
      saved = { work: true, step: resume.step, type: typeOfAudience(resume.audience), goal: resume.goal, org: resume.ministryName ?? "", wish: resume.wishPlan ?? undefined, interval: resume.wishInterval ?? undefined };
    }
    if (start === "ministry" && saved.step === "profile") saved.step = "type";
    if (!saved.owner) saved = withoutTyped(saved);
    if (userId) forgetTypedEmail(); else saved.email = typedEmail() || undefined;
    delete saved.owner;
    const before = ["welcome", "tour", "email", "verify"].includes(saved.step ?? "welcome");
    const step = start !== "welcome" ? (before ? "profile" : saved.step) : (before ? (saved.step === "verify" ? "email" : saved.step) : "welcome");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- session storage exists only in the browser, after the first paint.
    setKept((current) => ({ ...current, ...saved, step: (resume && saved.work && saved.step === resume.step ? resume.step : step) ?? current.step, email: saved.email || current.email, name: saved.name || current.name }));
    setReady(true);
  }, [start, userId, home, resume]);
  useEffect(() => { if (ready) keepInTab({ ...(owner.current ? kept : withoutTyped(kept)), owner: owner.current }); }, [ready, kept]);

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
    if (!first) requestAnimationFrame(() => { if (step !== "verify" && step !== "email") document.querySelector<HTMLElement>("[data-onboarding] h1")?.focus(); });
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
  const resumeSaves = useRef<Promise<unknown>>(Promise.resolve());
  // The ministry questions are also kept on the server as they are answered, so they can be finished on another device.
  useEffect(() => {
    if (!ready || !signedIn || !work || !isResumeStep(step)) return;
    // One save at a time, in order: a slow earlier one must not land after a later one. One that hangs is given up, so it does not hold back the rest.
    const timer = setTimeout(() => { resumeSaves.current = resumeSaves.current.then(() => request("/api/account/onboarding/resume", { method: "PUT", signal: AbortSignal.timeout(10_000),
      body: { audience: type ? typeAudience[type] : null, goal, ministryName: org.trim() || null, step, wishPlan: kept.wish ?? null, wishInterval: kept.wish ? kept.interval ?? "year" : null } })); }, 400);
    return () => clearTimeout(timer);
  }, [ready, signedIn, work, step, type, goal, org, kept.wish, kept.interval, request]);

  const go = useCallback((to: Step) => { setError(""); setRetry(null); keep({ step: to }); window.scrollTo(0, 0); }, [keep]);
  const slides = work ? ministrySlides : personalSlides;
  const nextTour = () => { if (slide < slides.length - 1) keep({ slide: slide + 1 }); else go(signedIn ? "profile" : "email"); };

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
    sending.current = true; setBusy(true); setError(""); setRetry(null);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: "sign-in" });
      const refused = result.error && limit(result.error);
      if (result.error && !refused) { setError(t("email.sendFailed")); if (resend && serverFailed(result.error)) setRetry("send"); return; }
      if (refused) {
        // No new code for now: one already in the inbox can still be typed.
        if (!resend) { setFromInbox(true); setCode(""); setInvalid(false); go("verify"); }
        setError(refused); setResendAt(Date.now() + RESEND_SECONDS * 1000); return;
      }
      setFromInbox(false); setCode(""); setInvalid(false); setResendAt(Date.now() + RESEND_SECONDS * 1000);
      if (!resend) go("verify");
    } catch { setError(t("email.connectionFailed")); if (resend) setRetry("send"); }
    finally { sending.current = false; setBusy(false); }
  }
  async function verify(digits: string) {
    if (sending.current) return;
    sending.current = true; setBusy(true); setError(""); setRetry(null);
    try {
      const result = await authClient.signIn.emailOtp({ email: email.trim(), otp: digits });
      // A failure of the server says nothing about the code.
      const refused = result.error && limit(result.error);
      if (refused) { setError(refused); return; }
      if (result.error) {
        if (serverFailed(result.error)) { setError(t("email.connectionFailed")); setRetry("check"); }
        // A used-up code says so; any other refusal is the code itself.
        else { setInvalid(true); if (result.error.code === "TOO_MANY_ATTEMPTS") setError(requestError(result.error)); }
        return;
      }
      const signedInAs = result.data.user.id;
      await Promise.all([forgetOthersAfterSignIn(signedInAs), forgetBibleDataAfterSignIn(signedInAs)]);
      owner.current = signedInAs;
      forgetTypedEmail();
      setSignedIn(true);
      // Only someone who has not finished their profile and has no ministry goes on (the rule of /welcome). Anyone else, and anyone whose account could not
      // be read, goes where signing in always takes them: the step is never shown on a guess.
      const read = <T,>(url: string) => fetch(url, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<T> : null).catch(() => null);
      const [profile, ministries] = await Promise.all([read<{ onboarding?: string; name?: string; image?: string | null }>("/api/account/profile"), read<unknown[]>("/api/workspaces")]);
      if (profile?.onboarding !== "pending" || !ministries || ministries.length > 0) { keepInTab(null); window.location.replace(signInDestination(new URLSearchParams(window.location.search))); return; }
      if (profile.name && !name) keep({ name: profile.name });
      setPhoto(profile.image ?? null);
      go("profile");
    } catch { setError(t("email.connectionFailed")); setRetry("check"); }
    finally { sending.current = false; setBusy(false); }
  }
  function codeChanged(value: string) { setCode(value); setInvalid(false); setError(""); setRetry(null); }

  /** The person's own picture, through the same route as in Settings: made a small picture here (nothing else of the file, its location included, leaves the device). */
  function sendPhoto(file: File) {
    const sent = (async () => {
      let blob: Blob;
      try { blob = await encodeProfilePhoto(file); } catch (problem) { return t(problem instanceof PhotoEncodeError && problem.reason === photoFailure.unreadable ? "profile.photoUnreadable" : "profile.photoFailed"); }
      const response = await fetch("/api/account/photo", { method: "PUT", headers: { "Content-Type": blob.type }, body: blob, signal: AbortSignal.timeout(30_000) }).catch(() => null);
      const saved = response?.ok ? await response.json().catch(() => null) as { image?: string } | null : null;
      if (!saved?.image) return t("profile.photoFailed");
      setPhoto(saved.image);
      refreshMyPhoto();
      return null;
    })();
    sendingPhoto.current = sent;
    return sent;
  }
  async function removePhoto() {
    const response = await fetch("/api/account/photo", { method: "DELETE" }).catch(() => null);
    if (!response?.ok) return t("profile.photoFailed");
    setPhoto(null);
    refreshMyPhoto();
    return null;
  }

  async function saveProfile(skip: boolean) {
    if (sending.current) return;
    sending.current = true; setBusy(true); setError("");
    try {
      if (!skip) await sendingPhoto.current.catch(() => undefined);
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

  /** A picture that cannot be used is said at once, not after the ministry is made. */
  async function chooseLogo(file: File) {
    // Opened here, so a broken file is refused now and not after the ministry is made.
    const checked = await prepareMedia(file, publicPicturePolicy);
    setLogoProblem(checked.ok ? "" : pictureProblems(checked.problem, { mb: pictureSourceMaxBytes / (1024 * 1024) }));
    if (checked.ok) setLogo(file);
  }
  /** Creates the ministry once, then adds what can fail without losing it: its address and logo. What was not saved is said on its Home. */
  async function createMinistry() {
    if (sending.current || !org.trim()) return;
    sending.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/workspaces", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: org.trim(), audience: type ? typeAudience[type] : null, timeZone: browserTimeZone() ?? "UTC", goal, setup: true, wish: kept.wish, wishInterval: kept.wish ? kept.interval ?? "year" : undefined }) }).catch(() => null);
      const created = response?.ok ? await response.json().catch(() => null) as { tenantId?: string } | null : null;
      const tenant = created?.tenantId ?? await ownMinistry();
      if (!tenant) {
        // A refusal (only Harvest's list may start one for now) is said as the server says it.
        const refused = response?.status === 403 ? await response.json().catch(() => null) as { error?: string } | null : null;
        setError(refused?.error ?? t("plan.createFailed")); sending.current = false; setBusy(false); return;
      }
      let missed = false;
      // An address known to be taken is not asked for; where the answer is unknown (a busy minute) it is tried and reported.
      const taken = address?.handle === handle && address.open && !address.available;
      if (handle && address?.open !== false && !taken) missed = !(await request(`/api/workspaces/${tenant}/link-in-bio`, { method: "PUT", body: { version: 0, handle } })).ok;
      if (logo) {
        const file = await uploadCatalogFile(request, tenant, logo, { publicPicture: true });
        missed = !(file.ok && (await request(`/api/workspaces/${tenant}/profile`, { method: "PUT", body: { version: 0, fields: { logo: { value: file.id, visibility: "public" } } } })).ok) || missed;
      }
      keepInTab(null);
      window.location.replace(missed ? `${ministryHomePath(tenant)}?setup=missed` : ministryHomePath(tenant));
    } catch { setError(t("plan.createFailed")); sending.current = false; setBusy(false); }
  }

  const checked = address && address.handle === handle ? address : null;
  /** What the name step's Continue asks: a name, and where an address is wanted, a free one. */
  const nameReady = Boolean(org.trim()) && !(Boolean(handle) && address?.open === true && !checked?.available);
  const dots = (at: typeof ministrySteps[number]) => work ? { dot: ministrySteps.indexOf(at), dots: ministrySteps.length } : {};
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
        <div className="ob-copy"><h1 tabIndex={-1}>{t(`${key}.title`)}</h1><p>{t(`${key}.body`)}</p><Main type="button" data-swipe-next="" onClick={nextTour}>{t(slide < slides.length - 1 ? "next" : "getStarted")}</Main></div></>;
      break;
    }
    case "profile":
      screen = <form className="ob-form" onSubmit={(event: FormEvent) => { event.preventDefault(); void saveProfile(false); }}>
        <Top dot={0} dots={work ? ministrySteps.length : undefined} skip={() => void saveProfile(true)} />
        <h1 tabIndex={-1}>{t("profile.title")}</h1>
        <ImageSlot shape="circle" tenantId="" label={t("profile.photo")} url={photo} bytes={photo ?? undefined} onFile={sendPhoto} onRemove={removePhoto} className="ob-face" />
        <Field id="ob-name" label={t("profile.name")}><Input id="ob-name" maxLength={100} value={name} autoComplete="name" onChange={(event) => keep({ name: event.target.value })} /></Field>
        <Field id="ob-city" label={t("profile.city")}><Input id="ob-city" maxLength={200} value={city} autoComplete="address-level2" onChange={(event) => keep({ city: event.target.value })} /></Field>
        <Problem error={error} />
        <div className="ob-foot"><Main data-swipe-next="" disabled={busy || !name.trim()}>{t("continue")}</Main></div></form>;
      break;
    case "type":
      picture = { choice: typePictures[type ?? "church"] };
      screen = <>
        <Top back={() => go("profile")} {...dots("type")} skip={() => { keep({ type: null }); go("goal"); }} />
        <div className="ob-copy"><h1 id="ob-type" tabIndex={-1}>{t("type.title")}</h1>
          <div className="ob-grid" role="radiogroup" aria-labelledby="ob-type" onKeyDown={onArrows}>{typeIds.map((id, index) => <Choice key={id} tile={typeTiles[index]} tabStop={type ? type === id : index === 0} label={t(`type.types.${id}`)} selected={type === id} onSelect={() => keep({ type: id })} />)}</div>
          <Main type="button" data-swipe-next="" disabled={!type} onClick={() => go("goal")}>{t("continue")}</Main></div></>;
      break;
    case "goal":
      picture = { choice: goalPictures[goal ?? "connect"] };
      screen = <>
        <Top back={() => go("type")} {...dots("goal")} skip={() => { keep({ goal: null }); go("name"); }} />
        <div className="ob-copy"><h1 id="ob-goal" tabIndex={-1}>{t("goal.title")}</h1>
          <div className="ob-list" role="radiogroup" aria-labelledby="ob-goal" onKeyDown={onArrows}>{goalIds.map((id, index) => <Choice key={id} tile={goalTiles[index]} tabStop={goal ? goal === id : index === 0} label={t(`goal.goals.${id}`)} selected={goal === id} onSelect={() => keep({ goal: id })} />)}</div>
          <Main type="button" data-swipe-next="" disabled={!goal} onClick={() => go("name")}>{t("continue")}</Main></div></>;
      break;
    case "name": {
      screen = <form className="ob-form" onSubmit={(event: FormEvent) => { event.preventDefault(); go("plan"); }}>
        <Top back={() => go("goal")} {...dots("name")} />
        <h1 tabIndex={-1}>{t("name.title")}</h1>
        <label className="ob-avatar ob-logo" data-empty={(!logoUrl && !initials(org)) || undefined}>{logoUrl
            // eslint-disable-next-line @next/next/no-img-element -- a local preview of the picture just chosen, not yet uploaded.
            ? <img className="ob-preview" src={logoUrl} alt="" />
            : <span aria-hidden="true">{initials(org) || <Church />}</span>}<span className="ob-camera"><Camera aria-hidden="true" /></span>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={t("name.logo")} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void chooseLogo(file); }} /></label>
        {logoProblem && <p role="alert" className="ob-small ob-warn text-center">{logoProblem}</p>}
        <Field id="ob-org" label={t("name.name")}><Input id="ob-org" maxLength={100} value={org} autoComplete="organization" onChange={(event) => keep({ org: event.target.value })} /></Field>
        {address?.open !== false && <Field id="ob-handle" label={t("name.address")}><span className="ob-address">
          <span className="ob-tile ob-globe" aria-hidden="true"><Globe /></span>
          <span className="ob-address-text"><span className="ob-address-line"><span aria-hidden="true">{t("name.at")}</span><Input id="ob-handle" maxLength={30} autoCapitalize="off" spellCheck={false} value={handle} onChange={(event) => keep({ handle: event.target.value.toLowerCase() })} /></span>
            <span className={cn("ob-small", checked && (checked.available ? "ob-ok" : "ob-warn"))} role="status">{!handle || !checked ? "" : checked.available ? t("name.free") : t("name.taken")}</span></span>
          {handle && checked?.available && <Check aria-hidden="true" className="ob-ok-mark" />}
        </span></Field>}
        <div className="ob-foot"><Main data-swipe-next="" disabled={!nameReady}>{t("continue")}</Main></div></form>;
      break;
    }
    case "plan":
      screen = <>
        <Top back={() => go("name")} {...dots("plan")} />
        <h1 tabIndex={-1}>{t("plan.title")}</h1><p className="ob-plan-lead">{t("plan.lead")}</p>
        <PlanCards wish={kept.wish} onWish={(wish) => keep({ wish })} interval={kept.interval ?? "year"} onInterval={(interval) => keep({ interval })} />
        <p className="ob-small ob-later">{t("plan.later")}</p>
        <Problem error={error} />
        <div className="ob-foot"><Main type="button" disabled={busy} onClick={() => void createMinistry()}>{t("plan.start")}</Main></div></>;
      break;
  }

  // Sideways swipes press this screen's own Back and Next (marked data-swipe-*). The plan has no marked Next: a ministry is made by its button only.
  const swipe = useStepSwipe(`${step}:${slide}`);

  if (start === "ministry" && !ready) return null;
  // The email and the code are the sign-in's own two steps, drawn the same way as on /sign-in; the landscape stays in place between them.
  if (step === "email" || step === "verify") return <div ref={swipe} data-onboarding={step} data-ready={ready || undefined}>
    <SignInSteps step={step === "email" ? "email" : "code"} email={email} onEmail={(value) => { keep({ email: value }); if (!owner.current) keepTypedEmail(value); }} onSend={() => void sendCode()} code={code} onCode={codeChanged}
      onComplete={(digits) => void verify(digits)} onResend={() => void sendCode(true)} onChangeEmail={() => { forgetTypedEmail(); go("email"); }} onBack={() => go("welcome")}
      legal={<LegalSignUpLine />} resendAt={resendAt} fromInbox={fromInbox} onRetry={retry === "check" ? () => void verify(code) : retry === "send" ? () => void sendCode(true) : undefined} busy={busy} invalid={invalid} error={error} />
  </div>;
  return <div className="ob" data-onboarding={step} data-ready={ready || undefined}>
    <main id="main-content" tabIndex={-1} className="ob-app">
      <section ref={swipe} className={cn("ob-screen", picture && "ob-pictured")} key={step}>
        {picture && <div className="ob-picture"><StepPicture picture={picture} /></div>}
        {screen}
      </section>
    </main>
  </div>;
}

