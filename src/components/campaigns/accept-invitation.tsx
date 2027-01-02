"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Eye, FolderOpen, UsersRound } from "lucide-react";
import { InvitationScreen, invitationButton as big } from "@/components/invitation-screen";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import { signOut } from "@/lib/sign-out";
import { notify } from "@/lib/toast";
import type { CampaignInvitationPreview } from "@/server/campaign-wizard-invitations";

type Accepted = { tenantId: string; draftId: string; department: string; role: "leader" | "member"; joined: boolean; open: boolean };

/** Accepting an invitation to a project department, on the shared invitation screen. The signed-in account must be the invited one; the server decides. */
export function AcceptInvitation({ token, email, invitation, signInHref }: { token: string; email: string | null; invitation: CampaignInvitationPreview | null; signInHref: string }) {
  const t = useTranslations("CampaignInvitation"), tw = useTranslations("CampaignWizard"), format = useFormatter(), router = useRouter(), request = useRequest();
  const [busy, setBusy] = useState(false), [done, setDone] = useState<Accepted | null>(null);
  async function accept() {
    setBusy(true);
    const result = await request<Accepted>("/api/campaign-invitations/accept", { method: "POST", body: { token } });
    setBusy(false);
    if (result.ok) { setDone(result.data); return; }
    // It changed since the page was read: read it again and show what it is now.
    if (result.status === 404 || result.status === 409) { router.refresh(); return; }
    notify.error(result.error);
  }
  async function switchAccount() {
    const result = await signOut(undefined, { force: true }).catch(() => undefined);
    if (result === null) return;
    if (!result || result.error) { notify.error(t("signOutFailed")); return; }
    window.location.replace(signInHref);
  }

  const again = !done && invitation?.state === "joined" ? invitation : null;
  // Joined now or before: the same words, and the same way on.
  const joined = done ? { tenantId: done.tenantId, draftId: done.draftId, department: done.department, role: done.role, open: done.open, added: done.joined }
    : again ? { ...again, added: false } : null;
  const state = joined ? "accepted" : invitation?.state ?? "signedOut";
  const ready = !done && invitation?.state === "ready" ? invitation : null;
  const department = (key: string) => tw(`departments.${key}` as "departments.volunteers");
  const lines = ready ? [
    { Icon: UsersRound, tone: "bg-[var(--hv-tile-blue)]", title: t("yourRole", { role: t(ready.role === "leader" ? "roleLeader" : "roleMember") }), text: department(ready.department) },
    { Icon: FolderOpen, tone: "bg-[var(--hv-tile-violet)]", title: t("canTitle"), text: t(ready.member ? "canMember" : "canProject") },
    { Icon: Eye, tone: "bg-[var(--hv-tile-green)]", title: t("seesTitle"), text: t("sees") },
  ] : undefined;
  const heading = ready ? ready.project ? t("titleProject", { ministry: ready.ministry, project: ready.project }) : t("title", { ministry: ready.ministry })
    : again ? t("alreadyTitle") : t(`${state as "signedOut" | "other" | "closed" | "accepted"}Title`);
  const body = ready ? undefined : joined ? [t("placed", { role: joined.role, department: department(joined.department) }), ...(joined.added && !joined.open && invitation?.state === "ready" ? [t("joined", { ministry: invitation.ministry })] : [])].join(" ")
    : invitation?.state === "other" ? t("otherBody", { email: invitation.email }) : t(`${state as "signedOut" | "closed"}Body`);
  const home = <Button asChild variant="outline" className={`${big} bg-card shadow-soft`}><Link href="/" prefetch={false}>{t("home")}</Link></Button>;

  return <InvitationScreen state={state} words={{ back: t("back"), close: t("closePage"), loading: t("loading") }} mark={ready?.ministry} heading={heading} body={body} lines={lines}
    from={ready?.inviter ? t("from", { name: ready.inviter }) : undefined}
    note={ready ? t("forUntil", { email: ready.email, date: format.dateTime(new Date(ready.expiresAt), { day: "numeric", month: "long" }) }) : undefined}
    footnote={email ? t("signedInAs", { email }) : undefined}
    actions={<>
      {ready && <>
        {/* Nothing is recorded: the invitation waits until it expires. */}
        <Button asChild variant="outline" className={`${big} bg-card shadow-soft`}><Link href="/" prefetch={false}>{t("later")}</Link></Button>
        <Button type="button" className={big} disabled={busy} onClick={() => void accept()}>{busy && <Spinner decorative size="sm" />}{t("accept")}</Button></>}
      {state === "signedOut" && <Button asChild className={big}><a href={signInHref}>{t("signIn")}</a></Button>}
      {state === "other" && <>{home}<Button type="button" className={big} onClick={() => void switchAccount()}>{t("switchAccount")}</Button></>}
      {state === "closed" && home}
      {joined && (joined.open ? <Button asChild className={big}><Link href={`/workspaces/${joined.tenantId}/campaigns/drafts/${joined.draftId}`}>{t("open")}</Link></Button> : home)}
    </>} />;
}
