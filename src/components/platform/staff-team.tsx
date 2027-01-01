"use client";
/** Harvest-owned composition of shadcn Sheet, Dialog, RadioGroup and the team rows (harvest-team `team`, `add`, `person`). Notes: docs/ui-sources/harvest-team-check.md. */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Clock } from "lucide-react";
import { StaffCard, StaffInitials, StaffPill, StaffRow, StaffSection, StaffTile } from "@/components/platform/staff-rows";
import { staffAdd } from "@/components/platform/staff-shell-context";
import { StaffTitle } from "@/components/platform/staff-side-frame";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import type { StaffRole } from "@/lib/staff-roles";
import type { TeamInvitation, TeamMember } from "@/server/platform/team";

type Open = { kind: "add" } | { kind: "person"; id: string } | { kind: "invited"; id: string } | { kind: "link"; path: string } | { kind: "confirm"; action: "remove" | "reset"; id: string } | null;
const dark = "h-12 w-full rounded-full bg-foreground text-base font-semibold text-background hover:bg-foreground/90";
const danger = "h-12 w-full rounded-full bg-foreground/[0.07] text-base font-semibold text-destructive hover:bg-foreground/10";
const never = () => () => {};

export function StaffTeam({ me, origin, members, invitations }: { me: string; /** The app's own address, for the link to send. */ origin: string; members: TeamMember[]; invitations: TeamInvitation[] }) {
  const t = useTranslations("StaffScreens.team"), format = useFormatter(), router = useRouter(), phone = useIsMobile();
  const [open, setOpenState] = useState<Open>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  // Choosing a role only marks it; the change is asked about first.
  const [picked, setPicked] = useState<StaffRole | null>(null), [asking, setAsking] = useState<"role" | "revoke" | null>(null);
  // The row or button that opened the sheet, where the focus goes back to.
  const opener = useRef<HTMLElement | null>(null);
  function setOpen(next: Open) {
    if (next && !open) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPicked(null); setAsking(null); setOpenState(next);
  }
  const returnFocus = (event: Event) => { if (opener.current?.isConnected) { event.preventDefault(); opener.current.focus(); } };
  // The phone header's "+" opens the same sheet.
  useEffect(() => {
    const add = () => setOpen({ kind: "add" });
    window.addEventListener(staffAdd, add);
    return () => window.removeEventListener(staffAdd, add);
  });
  // "Today" is the reader's day, so it is worked out on the device.
  const today = useSyncExternalStore(never, () => new Date().toDateString(), () => "");
  const close = () => { setOpen(null); setError(null); };
  const date = (value: string) => format.dateTime(new Date(value), { month: "long", day: "numeric" });
  const roleName = (role: StaffRole) => t(role);
  function signedIn(member: TeamMember) {
    if (member.userId === me) return t("you");
    if (!member.signedIn) return t("never");
    const day = new Date(member.signedIn).toDateString();
    if (today && day === today) return t("today");
    if (today && day === new Date(new Date(today).getTime() - 1000).toDateString()) return t("yesterday");
    return t("on", { date: date(member.signedIn) });
  }
  async function send(url: string, method: string, body?: unknown) {
    setBusy(true); setError(null);
    const response = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    setBusy(false);
    if (response?.status === 401) { router.push("/platform/check?next=/platform/team"); return null; }
    if (!response?.ok) { setError(response?.status === 409 ? t("lastOwner") : t("failed")); return null; }
    router.refresh();
    return (await response.json()) as { path?: string };
  }
  const person = open && (open.kind === "person" || open.kind === "confirm") ? members.find((m) => m.userId === open.id) : undefined;
  const invited = open?.kind === "invited" ? invitations.find((i) => i.id === open.id) : undefined;

  const memberRow = (member: TeamMember) => <StaffRow key={member.userId} lead={<StaffInitials name={member.name} round />} title={member.name} sub={signedIn(member)}
    trail={<StaffPill tone={member.role === "owner" ? "blue" : "grey"}>{roleName(member.role)}</StaffPill>}
    onClick={member.userId === me ? undefined : () => setOpen({ kind: "person", id: member.userId })} />;
  const inviteRow = (item: TeamInvitation) => <StaffRow key={item.id} lead={<StaffInitials name={item.email} round />} title={item.email} sub={t("until", { date: date(item.expiresAt) })}
    trail={<StaffPill>{roleName(item.role)}</StaffPill>} onClick={() => setOpen({ kind: "invited", id: item.id })} />;

  const title = open?.kind === "add" ? t("addTitle") : open?.kind === "link" ? t("linkTitle") : open?.kind === "confirm" && person ? t(open.action === "remove" ? "removeTitle" : "resetTitle", { name: person.name }) : null;
  const body = open?.kind === "add" ? <AddForm busy={busy} onSend={async (email, role) => { const made = await send("/api/platform/team/invitations", "POST", { email, role }); if (made?.path) setOpen({ kind: "link", path: made.path }); }} />
    : open?.kind === "link" ? <LinkToCopy link={`${origin}${open.path}`} onClose={close} />
    : open?.kind === "confirm" && person ? <div className="space-y-3"><p className="text-center text-[15px] text-muted-foreground">{t(open.action === "remove" ? "removeBody" : "resetBody")}</p>
        <Button type="button" variant={open.action === "remove" ? "ghost" : "default"} className={open.action === "remove" ? danger : dark} disabled={busy} onClick={() => void (async () => {
          const done = open.action === "remove" ? await send(`/api/platform/team/members/${encodeURIComponent(person.userId)}`, "DELETE") : await send(`/api/platform/team/members/${encodeURIComponent(person.userId)}/reset`, "POST");
          if (done) { if (done.path) setOpen({ kind: "link", path: done.path }); else close(); }
        })()}>{t(open.action === "remove" ? "removeConfirm" : "resetConfirm")}</Button></div>
    : open?.kind === "person" && person ? <div className="space-y-3">
        <div className="flex flex-col items-center gap-1 text-center"><StaffInitials name={person.name} round size="large" /><p className="mt-2 text-xl font-bold break-words">{person.name}</p><p className="text-base text-muted-foreground">{t("since", { date: date(person.since) })}</p></div>
        <RoleCards value={picked ?? person.role} roles={["admin", "helper", "owner"]} disabled={busy} onChange={setPicked} />
        {picked && picked !== person.role && <Button type="button" className={dark} disabled={busy} onClick={() => setAsking("role")}>{t("changeRole")}</Button>}
        <ul className="overflow-hidden rounded-2xl border"><StaffRow lead={<StaffTile colour="slate" icon={Clock} />} title={t("did", { name: person.name.split(" ")[0] ?? person.name })} href={`/platform/history?actor=${encodeURIComponent(person.userId)}`} />
          {person.role !== "owner" && <StaffRow title={t("reset")} onClick={() => setOpen({ kind: "confirm", action: "reset", id: person.userId })} />}</ul>
        <Button type="button" variant="ghost" className={danger} disabled={busy} onClick={() => setOpen({ kind: "confirm", action: "remove", id: person.userId })}>{t("remove")}</Button>
      </div>
    : invited ? <div className="space-y-3 text-center"><p className="text-xl font-bold break-words">{invited.email}</p><p className="text-base text-muted-foreground">{roleName(invited.role)}</p>
        <Button type="button" variant="ghost" className={danger} disabled={busy} onClick={() => setAsking("revoke")}>{t("revoke")}</Button></div>
    : null;
  const label = title ?? person?.name ?? invited?.email ?? "";
  const content = <>{error && <p role="alert" className="text-center text-sm font-medium text-destructive">{error}</p>}{body}</>;

  return <>
    <StaffTitle title={t("title")} actionInHeader action={<Button type="button" aria-label={t("add")} onClick={() => setOpen({ kind: "add" })}
      className="rounded-full max-lg:hidden lg:min-h-11 lg:bg-foreground lg:px-5 lg:text-[15px] lg:font-semibold lg:text-background lg:hover:bg-foreground/90">
      {t("add")}</Button>} />
    {/* The page is already named: by the phone's header, or the title on a computer. */}
    <StaffSection aria-label={t("members")} data-staff-team=""><StaffCard>{members.map(memberRow)}</StaffCard></StaffSection>
    {invitations.length > 0 && <StaffSection label={t("invited")} data-staff-invited=""><StaffCard>{invitations.map(inviteRow)}</StaffCard></StaffSection>}
    {open && (phone
      ? <Sheet open onOpenChange={(next) => { if (!next && !busy) close(); }}>
          <SheetContent side="bottom" fit className="gap-3 rounded-t-[26px] px-4 pb-6" aria-describedby={undefined} onCloseAutoFocus={returnFocus}>
            <SheetHeader className="px-0"><SheetTitle className={title ? "text-center text-lg" : "sr-only"}>{label}</SheetTitle></SheetHeader>{content}
          </SheetContent>
        </Sheet>
      : <Dialog open onOpenChange={(next) => { if (!next && !busy) close(); }}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-[26px] sm:max-w-[480px]" aria-describedby={undefined} onCloseAutoFocus={returnFocus}>
            <DialogHeader><DialogTitle className={title ? "text-center text-lg" : "sr-only"}>{label}</DialogTitle></DialogHeader>{content}
          </DialogContent>
        </Dialog>)}
    {person && picked && <ConfirmDialog open={asking === "role"} onOpenChange={(next) => { if (!next) setAsking(null); }} tone={picked === "owner" ? "destructive" : "neutral"}
      title={t(`ask.${picked}`, { name: person.name })} description={t(picked === "owner" ? "askOwnerBody" : "askBody")} confirmLabel={t("changeRole")} cancelLabel={t("cancel")}
      onConfirm={async () => { await send(`/api/platform/team/members/${encodeURIComponent(person.userId)}`, "PATCH", { role: picked }); setPicked(null); }} />}
    {invited && <ConfirmDialog open={asking === "revoke"} onOpenChange={(next) => { if (!next) setAsking(null); }} title={t("revokeTitle", { email: invited.email })} description={t("revokeBody")}
      confirmLabel={t("revoke")} cancelLabel={t("cancel")}
      onConfirm={async () => { if (await send(`/api/platform/team/invitations/${invited.id}`, "DELETE")) close(); }} />}
  </>;
}

function RoleCards({ value, roles, disabled, onChange }: { value: StaffRole; roles: StaffRole[]; disabled?: boolean; onChange: (role: StaffRole) => void }) {
  const t = useTranslations("StaffScreens.team");
  return <RadioGroup value={value} onValueChange={(next) => { if (next !== value) onChange(next as StaffRole); }} disabled={disabled} aria-label={t("can")} className="gap-2.5" data-form-plain="">
    {roles.map((role) => <Label key={role} htmlFor={`role-${role}`} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 border-border bg-card px-4 py-3 has-[[data-state=checked]]:border-primary">
      <span className="min-w-0 flex-1"><span className="block text-base font-semibold">{t(role)}</span><span className="block text-[13.5px] leading-snug font-normal text-muted-foreground">{t(`${role}Can`)}</span></span>
      <RadioGroupItem id={`role-${role}`} value={role} />
    </Label>)}
  </RadioGroup>;
}

function AddForm({ busy, onSend }: { busy: boolean; onSend: (email: string, role: StaffRole) => void }) {
  const t = useTranslations("StaffScreens.team");
  const [email, setEmail] = useState(""), [role, setRole] = useState<StaffRole>("helper");
  return <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); onSend(email.trim(), role); }}>
    <div className="space-y-1.5"><Label htmlFor="team-email">{t("email")}</Label>
      <Input id="team-email" type="email" required autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} className="h-13 rounded-2xl border-0 bg-foreground/[0.06] px-4 text-base" /></div>
    <p className="text-sm font-medium">{t("can")}</p>
    <RoleCards value={role} roles={["admin", "helper"]} onChange={setRole} />
    <Button type="submit" className={dark} disabled={busy || !email.trim()}>{t("invite")}</Button>
  </form>;
}

function LinkToCopy({ link, onClose }: { link: string; onClose: () => void }) {
  const t = useTranslations("StaffScreens.team");
  const [copied, setCopied] = useState(false);
  return <div className="space-y-3">
    <p className="text-center text-[15px] text-muted-foreground">{t("linkBody")}</p>
    <Input readOnly value={link} aria-label={t("linkTitle")} onFocus={(event) => event.currentTarget.select()} className="h-13 rounded-2xl border-0 bg-foreground/[0.06] px-4 text-base" data-staff-link="" />
    <Button type="button" className={dark} onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? t("copied") : t("copy")}</Button>
    <Button type="button" variant="ghost" className="h-12 w-full rounded-full" onClick={onClose}>{t("close")}</Button>
  </div>;
}
