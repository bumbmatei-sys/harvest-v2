/** Derived from Shadcn UI Kit item dashboard-modal3 (premium), registry retrieved 2026-12-10, approved 2026-12-05 (public catalog screens; reuse approved 10 Dec 2026 for the HC-18 referral screens): the contact picker (search over member rows with a check mark when chosen, the chosen people and the action in the footer), shown in place in the Settings pop-up. Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";

import { useRequest } from "@/hooks/use-request";
import { liaisonCandidates } from "@/lib/church-referral-ui";
import { sortMembers, type MemberAccess } from "@/lib/member-access-ui";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SavedStatus } from "@/components/settings/saved-status";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import { firstCharacter } from "@/lib/initials";

type Loaded = { members: MemberAccess[]; liaisons: string[] };

/**
 * Settings > Referrals (owners and admins, as the liaison route): choose the staff who receive referrals from linked churches. Only people the server
 * accepts are offered (owners, admins, members, and collaborators with Connect manage access); each tick saves the whole list and the database checks every
 * person again. A ministry with no liaison cannot receive referrals.
 */
export function ReferralLiaisonsPanel({ tenantId }: { tenantId: string }) {
  const t = useTranslations("ChurchReferrals.liaisons"), request = useRequest();
  const [data, setData] = React.useState<Loaded | "error" | null>(null), [attempt, setAttempt] = React.useState(0);
  const [chosen, setChosen] = React.useState<Set<string>>(new Set()), [error, setError] = React.useState<string | null>(null);
  // Saves by itself on every tick; a refused list goes back to what the server holds.
  const autosave = useSettingsAutosave<string[]>(async (userIds) => {
    setError(null);
    const result = await request<{ liaisons: { userId: string }[] }>(`/api/workspaces/${tenantId}/church-referrals/liaisons`, { method: "PUT", body: { userIds } });
    if (!result.ok) { setError(result.error); setData((current) => { if (current && current !== "error") setChosen(new Set(current.liaisons)); return current; }); return false; }
    const ids = result.data.liaisons.map((item) => item.userId);
    setData((current) => current && current !== "error" ? { ...current, liaisons: ids } : current);
    return true;
  }, { delay: 0 });
  React.useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const [members, liaisons] = await Promise.all([`/api/workspaces/${tenantId}/access`, `/api/workspaces/${tenantId}/church-referrals/liaisons`]
          .map((path) => fetch(path, { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : Promise.reject(new Error(String(response.status))))));
        if (controller.signal.aborted) return;
        const ids = (liaisons as { liaisons: { userId: string }[] }).liaisons.map((item) => item.userId);
        setData({ members: members as MemberAccess[], liaisons: ids }); setChosen(new Set(ids));
      } catch { if (!controller.signal.aborted) setData((current) => current ?? "error"); }
    })();
    return () => controller.abort();
  }, [tenantId, attempt]);
  const candidates = React.useMemo(() => data && data !== "error" ? sortMembers(liaisonCandidates(data.members)) : [], [data]);

  if (data === null) return <div className="max-w-xl space-y-3" aria-busy="true" data-testid="referral-liaisons-loading"><Skeleton className="h-11 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (data === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={() => { setData(null); setAttempt((value) => value + 1); }}>{t("retry")}</Button></AlertDescription></Alert>;

  function toggle(userId: string) {
    const next = new Set(chosen);
    if (next.has(userId)) next.delete(userId); else next.add(userId);
    setChosen(next);
    autosave.schedule(candidates.filter((member) => next.has(member.userId)).map((member) => member.userId));
  }
  const names = candidates.filter((member) => chosen.has(member.userId)).map((member) => member.name || member.email);

  return <div data-referral-liaisons-panel="">
    <section className="st-group" aria-labelledby="referral-liaisons-title">
      <h2 id="referral-liaisons-title" className="st-group-title">{t("title")}</h2>
      <div className="st-card">
        {candidates.length === 0 && <div className="st-empty"><h3>{t("noMatch")}</h3></div>}
        {candidates.map((member) => {
          const on = chosen.has(member.userId), name = member.name || member.email;
          return <button key={member.userId} type="button" className="st-item" aria-pressed={on} data-liaison-candidate={member.email} onClick={() => toggle(member.userId)}>
            <span className="st-tile"><span aria-hidden="true">{firstCharacter(name.trim()).toUpperCase()}</span></span>
            <span className="st-grow"><span className="st-title">{name}</span><span className="st-detail">{member.email}</span></span>
            <Check aria-hidden="true" className={cn("size-[18px] shrink-0 text-[var(--st-accent)]", !on && "invisible")} />
            <span className="sr-only">{on ? t("chosen") : t("notChosen")}</span>
          </button>;
        })}
      </div>
    </section>
    {error && <Alert variant="destructive" role="alert" data-liaison-error=""><AlertDescription>{error}</AlertDescription></Alert>}
    <p className="st-note" data-liaison-summary="">{names.length ? t("summary", { count: names.length, names: names.join(", ") }) : t("none")}</p>
    <SavedStatus state={autosave.state} />
  </div>;
}
