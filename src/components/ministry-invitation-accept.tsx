/** The ministry invitation, drawn by the shared invitation screen. */
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Eye, Lock, UsersRound } from "lucide-react";

import { InvitationScreen, invitationButton as big } from "@/components/invitation-screen";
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

/**
 * Accepting an invitation to a ministry. The token is read from the fragment once and the fragment is removed from the address bar; it is held in this
 * tab's session storage while a signed-out visitor signs in. Who invites and as what is read for the invited account only, and nothing changes until
 * the person joins or says no. Every other state has its own short screen with a way on.
 */
export function InvitationAccept({ email }: { email: string | null }) {
  const t = useTranslations("MinistryInvitation"), areas = useTranslations("MembersSettings.areas"), format = useFormatter();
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
  const heading = view.state === "loading" ? "" : view.state === "ready" ? t("title", { ministry: view.ministry }) : t(`${view.state}Title`);
  const body = view.state === "loading" || view.state === "ready" ? "" : view.state === "other" ? t("otherBody", { email: view.email }) : t(`${view.state}Body`);
  const home = <Button asChild variant="outline" className={`${big} bg-card shadow-soft`}><Link href="/" prefetch={false}>{t("home")}</Link></Button>;
  const open = (tenantId: string) => <Button asChild className={big}><Link href={ministryHomePath(tenantId)}>{t("open")}</Link></Button>;

  return <InvitationScreen state={view.state} words={{ back: t("back"), close: t("closePage"), loading: t("loading") }} loading={view.state === "loading"}
    mark={ready?.ministry} heading={heading} body={body} lines={ready ? lines : undefined} from={ready?.inviter ? t("from", { name: ready.inviter }) : undefined}
    note={ready ? t("forUntil", { email: ready.email, date: format.dateTime(new Date(ready.expiresAt), { day: "numeric", month: "long" }) }) : undefined}
    footnote={email && view.state !== "signedOut" ? t("signedInAs", { email }) : undefined}
    actions={<>
      {view.state === "ready" && <>
        <Button type="button" variant="outline" className={`${big} bg-card shadow-soft`} disabled={Boolean(busy)} onClick={() => void answer("decline")}>{busy === "decline" && <Spinner decorative size="sm" />}{t("decline")}</Button>
        <Button type="button" className={big} disabled={Boolean(busy)} onClick={() => void answer("join")}>{busy === "join" && <Spinner decorative size="sm" />}{t("join")}</Button></>}
      {view.state === "signedOut" && <Button asChild className={big}><a href={signIn}>{t("signIn")}</a></Button>}
      {view.state === "other" && <>{home}<Button type="button" className={big} onClick={() => void switchAccount()}>{t("switch")}</Button></>}
      {view.state === "accepted" && view.tenantId && open(view.tenantId)}
      {(view.state === "declined" || view.state === "closed") && home}
      {view.state === "failed" && <>{home}<Button type="button" className={big} onClick={() => { setView({ state: "loading" }); void read(); }}>{t("retry")}</Button></>}
    </>} />;
}
