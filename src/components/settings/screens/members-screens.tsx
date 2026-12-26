"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Church, KeyRound, LogOut, Mail, Plus, UserRound, UsersRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import { request as sendRequest, useRequest } from "@/hooks/use-request";
import { signOut as signOutDevice } from "@/lib/sign-out";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { AccessGrants } from "@/lib/access-areas";
import { areaRows, assignableRoles, filterMembers, grantsPayload, inviteLink, setGrant, declinedInvitations, openInvitations, roleFilters, sortMembers, type GrantChoice, type Invitation, type MemberAccess, type RoleFilter } from "@/lib/member-access-ui";
import { notify } from "@/lib/toast";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ChipRow } from "@/components/discover/discover-chips";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { SettingsList } from "@/components/settings/settings-list";
import { InviteDialog } from "@/components/settings/members/invite-dialog";
import { PhoneSheet, PhoneSheetClose, PhoneSheetContent, PhoneSheetCheck, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { firstCharacter } from "@/lib/initials";

export type MembersShell = { tenantId: string; ministryName: string; role: string; /** The viewer's own email, to find their own row. */ email: string };
type Offer = { outcome: string; id?: string; fromUserId?: string; toUserId?: string; expiresAt?: string } | null;
type Loaded = { members: MemberAccess[]; invitations: Invitation[]; offer: Offer };
type Data = Loaded | "error" | null;

/** The three reads every Members screen shares: who is in the ministry, open invitations and the pending ownership offer. Each change reloads them. */
function useMembers(tenantId: string) {
  const [data, setData] = useState<Data>(null), [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const get = (path: string) => fetch(path, { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : Promise.reject(new Error(String(response.status))));
    void (async () => {
      try {
        const [members, invitations, transfer] = await Promise.all([get(`/api/workspaces/${tenantId}/access`), get(`/api/workspaces/${tenantId}/invitations`), get(`/api/workspaces/${tenantId}/ownership-transfer`)]);
        if (!controller.signal.aborted) setData({ members: members as MemberAccess[], invitations: invitations as Invitation[], offer: (transfer as { offer: Offer }).offer });
      } catch { if (!controller.signal.aborted) setData((current) => current ?? "error"); }
    })();
    return () => controller.abort();
  }, [tenantId, attempt]);
  return { data, reload, retry: () => { setData(null); reload(); } };
}

function Shell({ screen, data, retry, children }: { screen: string; data: Data; retry: () => void; children: (loaded: Loaded) => React.ReactNode }) {
  const t = useTranslations("MembersSettings");
  if (data === null) return <div className="max-w-xl space-y-4" aria-busy="true" data-testid="members-loading"><Skeleton className="h-12 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (data === "error") return <div className="st-note" role="alert">{t("loadFailed")} <button type="button" className="st-textbtn" onClick={retry}>{t("retry")}</button></div>;
  return <div className="max-w-xl" data-settings-screen={screen}>{children(data)}</div>;
}

const initialOf = (member: Pick<MemberAccess, "name" | "email">) => firstCharacter((member.name?.trim() || member.email).trim()).toUpperCase();
/** The profile avatar's warm gradient with the person's initial (the reference's avatar), at the list (34px) or identity card (49px) size. */
function MemberAvatar({ member, size }: { member: Pick<MemberAccess, "name" | "email">; size: 34 | 49 }) {
  return <Avatar aria-hidden="true" className={cn("shrink-0 bg-[image:var(--hv-avatar-grad)] font-semibold text-[var(--hv-avatar-fg)]", size === 49 ? "size-[49px] text-base" : "size-[34px] text-xs")}>
    <AvatarFallback className="bg-transparent">{initialOf(member)}</AvatarFallback></Avatar>;
}
/** The role as the reference's tag: the owner's in the accent colour, the others neutral. */
function RoleBadge({ role, label }: { role: string; label: string }) {
  return <Badge variant="secondary" className={cn("rounded-md border-0 px-2 py-1 text-xs font-medium", role === "owner" ? "bg-[color-mix(in_srgb,var(--st-accent)_11%,transparent)] text-[var(--st-accent)]" : "bg-[var(--st-tile)] text-[var(--st-muted)]")}>{label}</Badge>;
}
const roleLabel = (t: ReturnType<typeof useTranslations>, role: string) => t(`roles.${role as "member"}`);

/**
 * Members and access, as in the Settings reference: the team with role chips, Invite, Invitations and Ownership rows; one member opens their role, the areas a
 * collaborator can open (None, View or Manage) and Remove; Invitations lists open invitations; Ownership sends, cancels, accepts or declines a transfer. Every change
 * goes through the existing access, invitation, member and ownership routes, and the database decides what the viewer may do.
 */
export function MembersScreens({ ministry, screen, item, onOpen }: { ministry: MembersShell; screen: string | null; item: string | null; onOpen: (key: string) => void }) {
  const { data, reload, retry } = useMembers(ministry.tenantId);
  if (screen === "member") return <Shell screen="members/member" data={data} retry={retry}>{(loaded) => <MemberScreen key={item ?? ""} ministry={ministry} loaded={loaded} userId={item} reload={reload} onOpen={onOpen} />}</Shell>;
  if (screen === "invitations") return <Shell screen="members/invitations" data={data} retry={retry}>{(loaded) => <InvitationsScreen ministry={ministry} loaded={loaded} reload={reload} />}</Shell>;
  if (screen === "ownership") return <Shell screen="members/ownership" data={data} retry={retry}>{(loaded) => <OwnershipScreen ministry={ministry} loaded={loaded} reload={reload} />}</Shell>;
  return <Shell screen="members" data={data} retry={retry}>{(loaded) => <TeamScreen ministry={ministry} loaded={loaded} reload={reload} onOpen={onOpen} />}</Shell>;
}

function TeamScreen({ ministry, loaded, reload, onOpen }: { ministry: MembersShell; loaded: Loaded; reload: () => void; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.members"), m = useTranslations("MembersSettings"), list = useTranslations("SettingsDialog.screens");
  const [filter, setFilter] = useState<RoleFilter>("all"), [inviting, setInviting] = useState(false);
  const members = useMemo(() => sortMembers(loaded.members), [loaded.members]), shown = filterMembers(members, "", filter);
  const open = openInvitations(loaded.invitations, new Date()).length;
  return <div data-members-panel="">
    <div className="mb-4"><ChipRow label={m("roleFilter")} labelHidden className="mx-0 px-0" chips={roleFilters.map((value) => ({ id: value, label: value === "all" ? m("allRoles") : roleLabel(m, value), active: filter === value, onSelect: () => setFilter(value) }))} /></div>
    {shown.length > 0 ? <SettingsList groups={[{ id: "team", label: t("team", { count: shown.length }), rows: shown.map((member) => ({
      id: member.userId, kind: "open" as const, icon: UserRound, leading: <MemberAvatar member={member} size={34} />, label: member.name || member.email, detail: member.email, valueNode: <RoleBadge role={member.role} label={roleLabel(m, member.role)} />, onSelect: () => onOpen(`members/member/${member.userId}`) })) }]} />
      : <div className="st-card st-group"><div className="st-empty"><span className="st-tile"><UsersRound aria-hidden="true" className="size-[22px]" /></span><h3>{m("noMatch")}</h3></div></div>}
    <div className="st-stack">
      <Button type="button" className="min-h-12 w-full rounded-xl bg-[var(--st-text)] text-[var(--st-bg)] hover:bg-[var(--st-text)]/90" onClick={() => setInviting(true)} data-invite-open=""><Plus aria-hidden="true" />{t("invite")}</Button>
      <Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" onClick={() => onOpen("members/invitations")}>{t("manageInvitations")}{open > 0 && <span className="text-muted-foreground">{open}</span>}</Button>
    </div>
    <SettingsList groups={[{ id: "manage", rows: [
      { id: "ownership", kind: "open", icon: KeyRound, label: list("members/ownership"), value: loaded.offer?.outcome === "pending" ? t("pending") : undefined, onSelect: () => onOpen("members/ownership") },
    ] }]} />
    <InviteDialog tenantId={ministry.tenantId} open={inviting} owner={ministry.role === "owner"} onOpenChange={setInviting} onInvited={reload} />
  </div>;
}

function MemberScreen({ ministry, loaded, userId, reload, onOpen }: { ministry: MembersShell; loaded: Loaded; userId: string | null; reload: () => void; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.members"), m = useTranslations("MembersSettings"), request = useRequest();
  const member = loaded.members.find((entry) => entry.userId === userId) ?? null, owner = ministry.role === "owner";
  const [role, setRole] = useState(member?.role ?? "member"), [grants, setGrants] = useState<AccessGrants>(member?.grants ?? {}), [admins, setAdmins] = useState(member?.canManageAdmins ?? false);
  const phone = useMediaQuery("(max-width: 1023.98px)"), [picking, setPicking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [removing, setRemoving] = useState(false), [leaving, setLeaving] = useState(false);
  if (!member) return <p className="st-note">{t("notFound")}</p>;
  const mine = member.email.toLowerCase() === ministry.email.toLowerCase(), locked = member.role === "owner";
  // Only an owner, or an admin with the right to manage admins, changes another admin; for anyone else the screen is read-only (the database refuses it too).
  const viewer = loaded.members.find((entry) => entry.email.toLowerCase() === ministry.email.toLowerCase()), adminLocked = member.role === "admin" && !mine && !owner && viewer?.canManageAdmins !== true;
  const name = member.name || member.email, options = (assignableRoles as readonly string[]).includes(member.role) ? [...assignableRoles] : [member.role, ...assignableRoles];
  async function save() {
    if (!member) return;
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${ministry.tenantId}/access`, { method: "PUT", body: { userId: member.userId, role, grants: grantsPayload(role, grants), canManageAdmins: role === "admin" && admins } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    notify.success(m("member.saved", { name }), { id: "member-access" });
    reload();
  }
  return <div data-member-screen={member.email}>
    <div className="st-identity"><MemberAvatar member={member} size={49} /><div className="min-w-0 flex-1"><h2 className="truncate">{name}</h2><p className="truncate">{member.email}</p></div><RoleBadge role={member.role} label={roleLabel(m, member.role)} /></div>
    {error && <p className="st-note" role="alert">{error}</p>}
    {locked || adminLocked ? <p className="st-note" data-owner-locked={locked ? "" : undefined} data-admin-locked={adminLocked ? "" : undefined}>{t(locked ? "ownerNote" : "adminNote")}</p> : <>
      {phone
        ? <SettingsList groups={[{ id: "role", label: m("member.role"), rows: [{ id: "role", kind: "open", icon: KeyRound, label: t("ministryRole"), value: roleLabel(m, role), onSelect: () => setPicking(true) }] }]} />
        : <FieldCard title={m("member.role")}>
          <CardField label={m("member.role")}>{(id) => <NativeSelect id={id} value={role} onChange={(event) => setRole(event.target.value)}>
            {options.map((value) => <NativeSelectOption key={value} value={value} disabled={value === "guest"}>{roleLabel(m, value)}</NativeSelectOption>)}</NativeSelect>}</CardField>
        </FieldCard>}
      <PhoneSheet open={picking} onOpenChange={setPicking}>
        <PhoneSheetContent fit title={t("chooseRole")} closeLabel={m("cancel")}>
          {options.filter((value) => value !== "guest").map((value) => <PhoneSheetClose key={value} asChild>
            <button type="button" className={phoneSheetOption} aria-pressed={role === value} onClick={() => setRole(value)}><UserRound aria-hidden="true" />{roleLabel(m, value)}<PhoneSheetCheck show={role === value} /></button></PhoneSheetClose>)}
        </PhoneSheetContent>
      </PhoneSheet>
      {role === "admin" && owner && <SettingsList groups={[{ id: "admins", rows: [{ id: "manage-admins", kind: "switch", icon: UsersRound, label: m("manageAdmins"), checked: admins, onCheckedChange: setAdmins }] }]} />}
      {role === "collaborator" && <FieldCard title={t("featureAccess")}>
        {areaRows().map(({ area }) => <CardField key={area} label={m(`areas.${area}`)}>{(id) => <NativeSelect id={id} value={grants[area] ?? "none"} disabled={busy} data-grant-area={area}
          onChange={(event) => setGrants(setGrant(grants, area, event.target.value as GrantChoice))}>
          {(["none", "view", "manage"] as const).map((choice) => <NativeSelectOption key={choice} value={choice}>{m(`grants.${choice}`)}</NativeSelectOption>)}</NativeSelect>}</CardField>)}
      </FieldCard>}
      <div className="st-stack"><Button type="button" className="min-h-12 w-full rounded-xl" disabled={busy} onClick={() => void save()}>{m("member.save")}</Button></div>
      {!mine && <div className="st-stack"><button type="button" className="st-textbtn st-danger" onClick={() => setRemoving(true)}>{t("remove")}</button></div>}
    </>}
    {mine && !locked && <div className="st-stack"><button type="button" className="st-textbtn st-danger" onClick={() => setLeaving(true)}><LogOut aria-hidden="true" className="size-4" />{t("leave")}</button></div>}
    <ConfirmDialog tone="destructive" open={removing} onOpenChange={setRemoving} title={t("removeTitle")} description={t("removeBody", { name, ministry: ministry.ministryName })} cancelLabel={m("cancel")} confirmLabel={t("removeConfirm")}
      onConfirm={async () => {
        const result = await request(`/api/workspaces/${ministry.tenantId}/members/${member.userId}`, { method: "DELETE" });
        if (!result.ok) return result.error;
        notify.success(t("removed"), { id: "member-removed" }); reload(); onOpen("members");
      }} />
    <LeaveConfirm ministry={ministry} open={leaving} onOpenChange={setLeaving} />
  </div>;
}

function LeaveConfirm({ ministry, open, onOpenChange }: { ministry: MembersShell; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("SettingsScreens.members"), m = useTranslations("MembersSettings"), request = useRequest(), router = useRouter();
  return <ConfirmDialog tone="destructive" open={open} onOpenChange={onOpenChange} title={t("leaveTitle")} description={t("leaveBody", { ministry: ministry.ministryName })} cancelLabel={m("cancel")} confirmLabel={t("leaveConfirm")}
    onConfirm={async () => {
      const result = await request(`/api/workspaces/${ministry.tenantId}/leave`, { method: "POST", body: {} });
      if (!result.ok) return result.error;
      router.replace("/"); router.refresh();
    }} />;
}

function InvitationsScreen({ ministry, loaded, reload }: { ministry: MembersShell; loaded: Loaded; reload: () => void }) {
  const t = useTranslations("SettingsScreens.members"), m = useTranslations("MembersSettings"), format = useFormatter(), request = useRequest();
  const [again, setAgain] = useState<Invitation | null>(null);
  const [inviting, setInviting] = useState(false), [selected, setSelected] = useState<(Invitation & { expired: boolean }) | null>(null), [revoking, setRevoking] = useState(false), [error, setError] = useState("");
  const open = openInvitations(loaded.invitations, new Date()), declined = declinedInvitations(loaded.invitations);
  const date = (invitation: Invitation & { expired: boolean }) => m(invitation.expired ? "invitations.expiredOn" : "invitations.expiresOn", { date: format.dateTime(new Date(invitation.expiresAt), { day: "numeric", month: "short" }) });
  async function newLink() {
    if (!selected) return;
    setError("");
    const result = await request<unknown>(`/api/workspaces/${ministry.tenantId}/invitations/${selected.id}`, { method: "POST", body: { action: "reissue_link" } });
    if (!result.ok) { setError(result.error); return; }
    const link = inviteLink(result.data, new URL(document.baseURI).origin);
    if (link) await navigator.clipboard?.writeText(link).then(() => notify.success(m("invite.copied"), { id: "member-invite-copy" }), () => undefined);
    else notify.success(m("invite.notSent"), { id: "member-invite-copy" });
    setSelected(null); reload();
  }
  return <div>
    {open.length > 0 ? <SettingsList groups={[{ id: "pending", label: t("pendingInvitations"), rows: open.map((invitation) => ({ id: invitation.id, kind: "open" as const, icon: Mail, label: invitation.email, detail: date(invitation), value: roleLabel(m, invitation.role), onSelect: () => { setError(""); setSelected(invitation); } })) }]} />
      : <div className="st-card st-group"><div className="st-empty"><span className="st-tile"><Mail aria-hidden="true" className="size-[22px]" /></span><h3>{t("noInvitations")}</h3><p>{t("noInvitationsBody")}</p></div></div>}
    {/* Someone who said no can be invited again: the row opens the same Invite dialog. */}
    {declined.length > 0 && <SettingsList groups={[{ id: "declined", label: t("declinedInvitations"), rows: declined.map((invitation) => ({ id: invitation.id, kind: "open" as const, icon: Mail, label: invitation.email, value: t("saidNo"), onSelect: () => { setAgain(invitation); setInviting(true); } })) }]} />}
    <div className="st-stack"><Button type="button" className="min-h-12 w-full rounded-xl bg-[var(--st-text)] text-[var(--st-bg)] hover:bg-[var(--st-text)]/90" onClick={() => setInviting(true)}><Plus aria-hidden="true" />{t("invite")}</Button></div>
    <InviteDialog key={again?.id ?? "new"} tenantId={ministry.tenantId} open={inviting} owner={ministry.role === "owner"} onOpenChange={(next) => { setInviting(next); if (!next) setAgain(null); }} onInvited={reload}
      start={again ? { email: again.email, role: assignableRoles.find((role) => role === again.role) ?? "member", grants: again.grants } : undefined} />
    <Dialog open={selected !== null && !revoking} onOpenChange={(next) => { if (!next) setSelected(null); }}>
      <DialogContent className="sm:max-w-sm" data-invitation-dialog="">
        <DialogHeader><DialogTitle>{t("manageInvitation")}</DialogTitle><DialogDescription>{selected ? [selected.email, roleLabel(m, selected.role)].join(t("separator")) : ""}</DialogDescription></DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-col gap-2">
          <button type="button" className="st-button" onClick={() => void newLink()}>{t("newLink")}</button>
          <button type="button" className="st-textbtn st-danger" onClick={() => setRevoking(true)}>{t("revoke")}</button>
        </div>
      </DialogContent>
    </Dialog>
    <ConfirmDialog tone="destructive" open={revoking} onOpenChange={(next) => { setRevoking(next); if (!next) setSelected(null); }} title={m("invitations.revokeTitle")} description={selected ? m("invitations.revokeBody", { email: selected.email }) : ""}
      cancelLabel={m("cancel")} confirmLabel={m("invitations.revokeConfirm")}
      onConfirm={async () => {
        if (!selected) return;
        const result = await request(`/api/workspaces/${ministry.tenantId}/invitations/${selected.id}`, { method: "DELETE" });
        if (!result.ok) return result.error;
        notify.success(m("invitations.revoked"), { id: "member-revoke" }); setSelected(null); reload();
      }} />
  </div>;
}

function OwnershipScreen({ ministry, loaded, reload }: { ministry: MembersShell; loaded: Loaded; reload: () => void }) {
  const t = useTranslations("SettingsScreens.members"), m = useTranslations("MembersSettings"), format = useFormatter(), router = useRouter();
  const [target, setTarget] = useState<MemberAccess | null>(null), [cancelling, setCancelling] = useState(false), [error, setError] = useState(""), [stale, setStale] = useState(false);
  async function signInAgain() {
    if (await signOutDevice(undefined, { force: true }).catch(() => undefined) === null) return;
    window.location.replace(`/sign-in?next=${encodeURIComponent(`/workspaces/${ministry.tenantId}/crm/people?settings=members/ownership`)}`);
  }
  const me = loaded.members.find((entry) => entry.email.toLowerCase() === ministry.email.toLowerCase()) ?? null;
  const ownerMember = loaded.members.find((entry) => entry.role === "owner") ?? null, offer = loaded.offer?.outcome === "pending" ? loaded.offer : null;
  const nameOf = (id?: string) => { const found = loaded.members.find((entry) => entry.userId === id); return found ? (found.name || found.email) : ""; };
  const incoming = offer !== null && me !== null && offer.toUserId === me.userId, isOwner = ministry.role === "owner";
  const eligible = loaded.members.filter((entry) => entry.role === "admin");
  async function act(body: object, done: string, after?: () => void) {
    setError("");
    // Not useRequest: an older sign-in is asked to sign in again here, not sent away at once.
    const result = await sendRequest(`/api/workspaces/${ministry.tenantId}/ownership-transfer`, { method: "POST", body });
    if (!result.ok && result.details?.code === "REAUTH_REQUIRED") { setStale(true); return; }
    if (!result.ok && result.status === 401) { router.replace("/sign-in"); return; }
    if (!result.ok) { setError(result.error); return result.error; }
    notify.success(done, { id: "ownership-transfer" }); reload(); after?.();
  }
  return <div>
    {error && <p className="st-note" role="alert">{error}</p>}
    {stale && <Alert role="alert" className="mb-[21px]"><AlertDescription className="flex flex-wrap items-center gap-3">{t("reauth")}<Button type="button" className="min-h-11 w-full rounded-full lg:w-auto" onClick={() => void signInAgain()}>{t("signInAgain")}</Button></AlertDescription></Alert>}
    <SettingsList groups={[{ id: "current", label: t("currentOwner"), rows: [
      { id: "owner", kind: "value", icon: KeyRound, label: t("ownerLabel"), value: ownerMember ? (ownerMember.name || ownerMember.email) : undefined },
      { id: "ministry", kind: "value", icon: Church, label: t("ministryLabel"), value: ministry.ministryName },
    ] }]} />
    <p className="st-intro">{t("ownershipIntro")}</p>
    {offer && <>
      <SettingsList groups={[{ id: "pending", label: t("pendingTransfer"), rows: [
        { id: "recipient", kind: "value", icon: UserRound, label: t("recipient"), value: nameOf(offer.toUserId) },
        ...(offer.expiresAt ? [{ id: "expires", kind: "value" as const, icon: Mail, label: t("expiresLabel"), value: format.dateTime(new Date(offer.expiresAt), { day: "numeric", month: "short" }) }] : []),
        ...(isOwner ? [{ id: "cancel", kind: "open" as const, icon: UserRound, label: t("cancelTransfer"), destructive: true, onSelect: () => setCancelling(true) }] : []),
      ] }]} />
      {incoming && <div className="st-stack" data-ownership-request="">
        <p className="st-note">{t("incomingBody", { name: nameOf(offer.fromUserId), ministry: ministry.ministryName })}</p>
        <button type="button" className="st-button max-lg:rounded-full!" onClick={() => void act({ action: "accept", offerId: offer.id }, t("accepted"), () => router.refresh())}>{t("accept")}</button>
        <button type="button" className="st-textbtn st-danger" onClick={() => void act({ action: "decline", offerId: offer.id }, t("declined"))}>{t("decline")}</button>
      </div>}
    </>}
    {!offer && isOwner && (eligible.length > 0
      ? <SettingsList groups={[{ id: "transfer", label: t("transferGroup"), rows: eligible.map((entry) => ({ id: entry.userId, kind: "open" as const, icon: UserRound, label: entry.name || entry.email, value: roleLabel(m, entry.role), onSelect: () => setTarget(entry) })) }]} />
      : <p className="st-note">{t("noEligible")}</p>)}
    <p className="st-note">{t("ownershipNote")}</p>
    <ConfirmDialog tone="neutral" open={target !== null} onOpenChange={(next) => { if (!next) setTarget(null); }} title={t("transferTitle")} description={target ? t("transferBody", { name: target.name || target.email }) : ""} cancelLabel={m("cancel")} confirmLabel={t("transferConfirm")}
      onConfirm={async () => { if (!target) return; const id = target.userId; setTarget(null); return act({ action: "offer", recipientUserId: id }, t("sent")); }} />
    <ConfirmDialog tone="destructive" open={cancelling} onOpenChange={setCancelling} title={t("cancelTitle")} description={t("cancelBody")} cancelLabel={m("cancel")} confirmLabel={t("cancelTransfer")}
      onConfirm={async () => { if (!offer?.id) return; return act({ action: "cancel", offerId: offer.id }, t("cancelled")); }} />
  </div>;
}
