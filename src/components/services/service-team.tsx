/** Harvest-owned composition of the phone drawer, avatar, badge and buttons: a service's team, by the ministry's volunteer teams (U03-15). The places are ordinary volunteer shifts linked to the service; asking and taking off are the roster's own actions. A first team is made with the Volunteers team form. No new kit code. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ellipsis, Plus, Trash2, UserPlus } from "lucide-react";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import UserAvatar from "@/components/user-avatar";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { RoleDialog } from "@/components/volunteers/role-dialog";
import type { ServiceTeam } from "@/lib/service-team";

const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";

export function ServiceTeamSection({ tenantId, serviceId, title, team, times, onBeforeChange, newTeam, onNewTeam }: {
  tenantId: string; serviceId: string; title: string; team: ServiceTeam; /** The team form is open (the share drawer opens it too). */ newTeam: boolean; onNewTeam: (open: boolean) => void; /** When a team is asked to be there and until when. */ times: { startsAt: string; endsAt: string };
  /** Waits for the order to be saved, so a new shift takes the saved name and time. */ onBeforeChange: () => Promise<boolean> }) {
  const answers = useTranslations("SaveAnswer");
  const t = useTranslations("Services"), common = useTranslations("ComponentsAppShell"), request = useRequest(), router = useRouter();
  const [adding, setAdding] = useState(false), [asking, setAsking] = useState<string | null>(null), [person, setPerson] = useState<{ slotId: string; id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");

  async function change(body: object) {
    setBusy(true); setError("");
    if (!(await onBeforeChange())) { setBusy(false); return false; }
    const result = await request<{ warnings?: ("unavailable" | "double_booked")[] }>(`/api/workspaces/${tenantId}/volunteers`, { method: "POST", body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return false; }
    const warnings = result.data.warnings ?? [];
    if (warnings.length) notify.info(warnings.map((code) => t(code === "unavailable" ? "warnAway" : "warnBusy")).join(", "));
    router.refresh();
    return true;
  }
  const slot = team.slots.find((item) => item.id === asking);
  const free = team.teams.filter((role) => !team.slots.some((item) => item.roleId === role.id));
  const candidates = slot ? (team.teams.find((role) => role.id === slot.roleId)?.people ?? []).filter((who) => !slot.people.some((on) => on.key === who.key)) : [];
  const addSlot = (roleId: string, people: number) => change({ action: "slot", roleId, serviceId, title, ...times, needed: Math.min(500, Math.max(1, people)), open: false, eventId: null });
  /** The team is made, then put on this service. */
  async function makeTeam(body: object, _done?: string, _onClash?: (theirs: unknown) => void, key?: string) {
    setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/volunteers`, { method: "POST", body, ...(key ? { headers: { "Idempotency-Key": key } } : {}) });
    if (!result.ok) { notify.error(result.status === 0 || result.status >= 500 ? answers("maybeSavedSafe") : result.error); return false; }
    if (!(await addSlot(result.data.id, 1))) router.refresh();
    return true;
  }
  const places = (item: ServiceTeam["slots"][number], needed: number) => void change({ action: "places", slotId: item.id, needed });

  return <section aria-labelledby="service-team" className="flex flex-col gap-3" data-service-team="">
    <h2 id="service-team" className="px-1 text-sm font-semibold">{t("teamTitle")}</h2>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {team.slots.map((item) => <div key={item.id} className={card} data-service-slot={item.role}>
      <div className="flex min-h-12 items-center justify-between gap-2 px-4">
        <h3 className="min-w-0 truncate text-[15px] font-semibold">{item.role}</h3>
        <span className="text-xs text-muted-foreground">{t("filled", { filled: item.people.length, needed: item.needed })}</span>
      </div>
      <ul>{item.people.map((who) => <li key={who.assignmentId} className="flex min-h-14 items-center gap-3 border-t border-[var(--hv-row-line)] ps-4 pe-1" data-service-person="">
        <UserAvatar name={who.name || t("someone")} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{who.name || t("someone")}</span>
        {who.state !== "listed" && <Badge variant={who.state === "cannot" ? "destructive" : "secondary"}>{t(who.state)}</Badge>}
        <button type="button" aria-label={t("personActions", { name: who.name || t("someone") })} onClick={() => setPerson({ slotId: item.id, id: who.assignmentId, name: who.name || t("someone") })}
          className="flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Ellipsis aria-hidden="true" className="size-5" /></button>
      </li>)}</ul>
      <button type="button" onClick={() => setAsking(item.id)} data-service-ask="" className="flex min-h-13 w-full items-center gap-3 border-t border-[var(--hv-row-line)] px-4 text-start text-sm font-semibold text-[var(--hv-blue)] outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 dark:text-[color-mix(in_srgb,var(--hv-blue)_55%,var(--foreground))]">
        <UserPlus aria-hidden="true" className="size-5" />{t("askSomeone")}</button>
    </div>)}
    {team.teams.length === 0 ? <NoTeams onNewTeam={() => onNewTeam(true)} />
      : <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full font-semibold" onClick={() => setAdding(true)} data-service-add-team=""><Plus aria-hidden="true" />{t("addTeam")}</Button>}

    <PhoneSheet open={adding} onOpenChange={setAdding}>
      <PhoneSheetContent fit title={t("addTeam")} closeLabel={common("phoneBack")} className="overflow-y-auto">
        {free.map((role) => <button key={role.id} type="button" className={phoneSheetOption} disabled={busy} onClick={() => void addSlot(role.id, role.people.length).then((done) => { if (done) setAdding(false); })}>{role.name}</button>)}
        <button type="button" className={phoneSheetOption} onClick={() => { setAdding(false); onNewTeam(true); }}><Plus aria-hidden="true" />{t("newTeam")}</button>
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={Boolean(slot)} onOpenChange={(open) => { if (!open) setAsking(null); }}>
      {slot && <PhoneSheetContent fit title={slot.role} closeLabel={common("phoneBack")} className="overflow-y-auto" data-service-ask-drawer="">
        {candidates.length === 0 && <p className="py-3 text-sm text-muted-foreground">{t("nobodyToAsk")}</p>}
        {candidates.map((who) => <button key={who.key} type="button" className={phoneSheetOption} disabled={busy || slot.people.length >= slot.needed} onClick={() => void change({ action: "assign", slotId: slot.id, ...who.assign }).then((done) => { if (done) setAsking(null); })}>
          <UserAvatar name={who.name || t("someone")} /><span className="min-w-0 truncate">{who.name || t("someone")}</span></button>)}
        <div className="flex gap-2 pt-2">
          <Button type="button" variant="secondary" data-round="" className="min-h-11 flex-1 rounded-full" disabled={busy || slot.needed >= 500} onClick={() => places(slot, slot.needed + 1)}>{t("morePlaces")}</Button>
          <Button type="button" variant="secondary" data-round="" className="min-h-11 flex-1 rounded-full" disabled={busy || slot.needed <= Math.max(1, slot.people.length)} onClick={() => places(slot, slot.needed - 1)}>{t("fewerPlaces")}</Button>
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={Boolean(person)} onOpenChange={(open) => { if (!open) setPerson(null); }}>
      {person && <PhoneSheetContent fit title={person.name} closeLabel={common("phoneBack")}>
        <button type="button" className={cn(phoneSheetOption, "text-destructive")} disabled={busy} onClick={() => void change({ action: "remove", slotId: person.slotId, assignmentId: person.id }).then((done) => { if (done) setPerson(null); })}><Trash2 aria-hidden="true" />{t("removePerson")}</button>
      </PhoneSheetContent>}
    </PhoneSheet>
    {newTeam && <RoleDialog open onOpenChange={onNewTeam} role={null} context={{ act: makeTeam }} />}
  </section>;
}

export function NoTeams({ onNewTeam }: { onNewTeam: () => void }) {
  const t = useTranslations("Services");
  return <div className="flex flex-col gap-3" data-service-no-teams="">
    <p className="px-1 text-sm text-muted-foreground">{t("noTeams")}</p>
    <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full font-semibold" onClick={onNewTeam} data-service-new-team=""><Plus aria-hidden="true" />{t("newTeam")}</Button>
  </div>;
}
