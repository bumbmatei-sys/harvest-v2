/** Harvest-owned composition of the founder-approved invitation screen (docs/design/reference/public-pages, "Invitation to a ministry"): the shared calm cover, Button, Avatar and Spinner. No new kit code. */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, Eye, Lock, UsersRound, X } from "lucide-react";

import { CalmCover } from "@/components/cards/calm-cover";
import { Illustration } from "@/components/illustration/illustration";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { request } from "@/hooks/use-request";
import { holdInvitationToken, invitationTokenFromHash, takeInvitationToken } from "@/lib/workspace-invitation-token";
import { notify } from "@/lib/toast";
import { ministryHomePath } from "@/lib/ministry-landing";
import { signOut } from "@/lib/sign-out";
import type { InvitationPreview } from "@/server/access";

type Accepted = { tenantId: string; role: string; joined: boolean };
type State = { state: "loading" | "signedOut" | "accepted" | "declined" | "failed"; tenantId?: string } | InvitationPreview;
const signIn = "/sign-in?next=%2Finvitations%2Faccept";
const storage = () => { try { return window.sessionStorage; } catch { return undefined; } };
const card = "overflow-hidden rounded-2xl bg-card shadow-soft";
const big = "min-h-13 flex-1 rounded-full text-base";

/**
 * Accepting an invitation to a ministry. The token is read from the fragment once and the fragment is removed from the address bar; it is held in this
 * tab's session storage while a signed-out visitor signs in. Who invites and as what is read for the invited account only, and nothing changes until
 * the person joins or says no. Every other state has its own short screen with a way on.
 */
export function InvitationAccept({ email }: { email: string | null }) {
  const router = useRouter(), t = useTranslations("MinistryInvitation"), areas = useTranslations("MembersSettings.areas"), format = useFormatter();
  const token = useRef<string | null>(null);
  const [view, setView] = useState<State>({ state: "loading" }), [busy, setBusy] = useState<"" | "join" | "decline">("");

  async function read() {
    if (!token.current) { setView({ state: "closed" }); return; }
    const result = await request<InvitationPreview>("/api/workspace-invitations/preview", { method: "POST", body: { token: token.current } });
    if (result.ok) { takeInvitationToken(storage()); setView(result.data); return; }
    // The secret is no longer in the address: keep it for this tab until there is an answer, so a reload does not lose the invitation.
    holdInvitationToken(storage(), token.current);
    setView({ state: result.status === 401 ? "signedOut" : "failed" });
  }
  useEffect(() => {
    // The fragment is cleared right after it is read, so a second run (development strict mode) keeps the token it already has.
    const fromHash = invitationTokenFromHash(window.location.hash);
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
    const held = takeInvitationToken(storage());
    token.current ??= fromHash ?? held;
    if (!email) {
      if (token.current) holdInvitationToken(storage(), token.current);
      setView({ state: token.current ? "signedOut" : "closed" });
      return;
    }
    void read();
    // Another invitation link opened in this tab only changes the fragment, so the page is not loaded again.
    const next = () => {
      const incoming = invitationTokenFromHash(window.location.hash);
      if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
      if (incoming) { token.current = incoming; setView({ state: "loading" }); void read(); }
    };
    window.addEventListener("hashchange", next);
    return () => window.removeEventListener("hashchange", next);
    // Once per address; `read` only uses the token above.
  }, [email]);

  async function answer(kind: "join" | "decline") {
    setBusy(kind);
    const result = await request<Accepted>(`/api/workspace-invitations/${kind === "join" ? "accept" : "decline"}`, { method: "POST", body: { token: token.current } });
    setBusy("");
    if (result.ok) { setView(kind === "join" ? { state: "accepted", tenantId: result.data.tenantId } : { state: "declined" }); return; }
    if (result.status === 401) { holdInvitationToken(storage(), token.current!); window.location.replace(signIn); return; }
    // It changed since the page was read: read it again and show what it is now.
    if (result.status === 404 || result.status === 409 && (result.details?.reason === "expired" || result.details?.reason === "closed")) { void read(); return; }
    notify.error(result.error);
  }
  /** Signing out keeps the link for the account that signs in next, in this tab only. */
  async function switchAccount() {
    if (token.current) holdInvitationToken(storage(), token.current);
    // The shared helper asks first when something on this device is not sent yet; cancelling changes nothing. A sign-out that did not happen says so.
    const result = await signOut().catch(() => undefined);
    if (result === null) return;
    if (!result || result.error) { notify.error(t("switchFailed")); return; }
    // A full load, so nothing of the signed-out account stays on the page.
    window.location.replace(signIn);
  }

  const ready = view.state === "ready" ? view : null;
  const roleLine = ready ? ready.role === "collaborator"
    ? Object.keys(ready.grants).map((area) => areas(area)).join(", ")
    : t(`roles.${ready.role}.line`) : "";
  const lines = ready ? [
    { Icon: UsersRound, tone: "bg-[var(--hv-tile-blue)]", title: t("yourRole", { role: t(`roles.${ready.role}.name`) }), text: roleLine },
    { Icon: Eye, tone: "bg-[var(--hv-tile-green)]", title: t("seesTitle"), text: t("sees") },
    { Icon: Lock, tone: "bg-[var(--hv-tile-violet)]", title: t("yoursTitle"), text: t("yours") },
  ] : [];
  const initials = ready?.ministry.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toLocaleUpperCase()).join("") ?? "";
  const heading = view.state === "loading" ? "" : view.state === "ready" ? t("title", { ministry: view.ministry }) : t(`${view.state}Title`);
  const body = view.state === "loading" || view.state === "ready" ? "" : view.state === "other" ? t("otherBody", { email: view.email }) : t(`${view.state}Body`);
  const home = <Button asChild variant="outline" className={`${big} bg-card shadow-soft`}><Link href="/" prefetch={false}>{t("home")}</Link></Button>;
  const open = (tenantId: string) => <Button asChild className={big}><Link href={ministryHomePath(tenantId)}>{t("open")}</Link></Button>;

  return <main id="main-content" className="min-h-dvh bg-background lg:flex lg:items-center lg:justify-center lg:bg-[var(--hv-header)] lg:p-8">
    <div className="relative flex min-h-dvh w-full flex-col bg-background lg:min-h-0 lg:max-w-md lg:overflow-hidden lg:rounded-3xl lg:shadow-soft" data-invitation={view.state}>
      <div className="relative h-52 shrink-0 overflow-hidden">
        <CalmCover seed="invitation" variant="sea" className="absolute inset-0" />
        <div className="absolute inset-x-4 top-[calc(0.75rem+env(safe-area-inset-top))] flex justify-between">
          <Button type="button" variant="secondary" size="icon" data-round="" className="size-11 rounded-full bg-card shadow-soft" aria-label={t("back")} onClick={() => window.history.length > 1 ? router.back() : router.push("/")}><ChevronLeft aria-hidden="true" /></Button>
          <Button asChild variant="secondary" size="icon" data-round="" className="size-11 rounded-full bg-card shadow-soft"><Link href="/" prefetch={false} aria-label={t("closePage")}><X aria-hidden="true" /></Link></Button>
        </div>
      </div>
      <div className="relative -mt-7 flex flex-1 flex-col rounded-t-3xl bg-background px-5 pb-[calc(1rem+env(safe-area-inset-bottom))]" aria-live="polite">
        {ready && <span aria-hidden="true" className="mx-auto -mt-10 flex size-24 items-center justify-center rounded-full border-4 border-background bg-primary text-3xl font-bold text-primary-foreground">{initials}</span>}
        {view.state === "loading" ? <div className="flex flex-1 items-center justify-center py-16" role="status" aria-label={t("loading")}><Spinner className="size-6" /></div> : <>
          {view.state === "closed" && <div className="mt-auto flex justify-center pt-6"><Illustration name="notFound" /></div>}
          <h1 className={`text-center text-2xl font-bold tracking-tight text-balance break-words ${ready || view.state === "closed" ? "mt-4" : "mt-12"}`}>{heading}</h1>
          {ready ? <>
            {ready.inviter && <p className="mt-2 text-center text-muted-foreground">{t("from", { name: ready.inviter })}</p>}
            <ul className={`${card} mt-5 divide-y px-4`}>{lines.map(({ Icon, tone, title, text }) => <li key={title} className="flex items-center gap-3 py-3.5">
              <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-[var(--hv-tile-fg)] ${tone}`}><Icon className="size-5" /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{text}</span></span>
            </li>)}</ul>
            <p className="mt-4 text-center text-sm text-muted-foreground" data-invitation-for="">{t("forUntil", { email: ready.email, date: format.dateTime(new Date(ready.expiresAt), { day: "numeric", month: "long" }) })}</p>
          </> : <p className="mt-2 text-center text-muted-foreground">{body}</p>}
          <div className="mt-auto flex flex-wrap gap-3 pt-8">
            {view.state === "ready" && <>
              <Button type="button" variant="outline" className={`${big} bg-card shadow-soft`} disabled={Boolean(busy)} onClick={() => void answer("decline")}>{busy === "decline" && <Spinner decorative size="sm" />}{t("decline")}</Button>
              <Button type="button" className={big} disabled={Boolean(busy)} onClick={() => void answer("join")}>{busy === "join" && <Spinner decorative size="sm" />}{t("join")}</Button></>}
            {view.state === "signedOut" && <Button asChild className={big}><a href={signIn}>{t("signIn")}</a></Button>}
            {view.state === "other" && <>{home}<Button type="button" className={big} onClick={() => void switchAccount()}>{t("switch")}</Button></>}
            {view.state === "accepted" && view.tenantId && open(view.tenantId)}
            {(view.state === "declined" || view.state === "closed") && home}
            {view.state === "failed" && <>{home}<Button type="button" className={big} onClick={() => { setView({ state: "loading" }); void read(); }}>{t("retry")}</Button></>}
          </div>
          {email && view.state !== "signedOut" && <p className="pt-3 text-center text-xs text-muted-foreground">{t("signedInAs", { email })}</p>}
        </>}
      </div>
    </div>
  </main>;
}
