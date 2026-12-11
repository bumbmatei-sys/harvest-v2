/** Derived from Shadcn UI Kit item dashboard-modal3 (premium), registry retrieved 2026-12-10, approved 2026-12-05 (public catalog screens; reuse approved 10 Dec 2026 for the HC-18 referral screens): the contact picker (search over member rows with a check mark when chosen, the chosen people and the action in the footer), shown in place in the Settings pop-up. Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";

import { useRequest } from "@/hooks/use-request";
import { liaisonCandidates } from "@/lib/church-referral-ui";
import { sortMembers, type MemberAccess } from "@/lib/member-access-ui";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import UserAvatar from "@/components/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

type Loaded = { members: MemberAccess[]; liaisons: string[] };

/**
 * Settings > Referrals (owners and admins, as the liaison route): choose the staff who receive referrals from linked churches. Only people the server
 * accepts are offered (owners, admins, members, and collaborators with Connect manage access); Save replaces the list and the database checks every
 * person again. A ministry with no liaison cannot receive referrals.
 */
export function ReferralLiaisonsPanel({ tenantId }: { tenantId: string }) {
  const t = useTranslations("ChurchReferrals.liaisons"), request = useRequest();
  const [data, setData] = React.useState<Loaded | "error" | null>(null), [attempt, setAttempt] = React.useState(0);
  const [chosen, setChosen] = React.useState<Set<string>>(new Set()), [busy, setBusy] = React.useState(false), [error, setError] = React.useState<string | null>(null);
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

  const saved = new Set(data.liaisons);
  const changed = chosen.size !== saved.size || [...chosen].some((id) => !saved.has(id));
  async function save() {
    setBusy(true); setError(null);
    const userIds = candidates.filter((member) => chosen.has(member.userId)).map((member) => member.userId);
    const result = await request<{ liaisons: { userId: string }[] }>(`/api/workspaces/${tenantId}/church-referrals/liaisons`, { method: "PUT", body: { userIds } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    const ids = result.data.liaisons.map((item) => item.userId);
    setData((current) => current && current !== "error" ? { ...current, liaisons: ids } : current); setChosen(new Set(ids));
    notify.success(t("saved"), { id: "referral-liaisons" });
  }
  const names = candidates.filter((member) => chosen.has(member.userId)).map((member) => member.name ?? member.email);

  return <div className="max-w-xl space-y-4" data-referral-liaisons-panel="">
    <h3 className="text-sm font-semibold">{t("title")}</h3>
    <Command className="h-auto rounded-lg border shadow-soft">
      <CommandInput placeholder={t("find")} aria-label={t("find")} className="max-lg:min-h-11" />
      <CommandList className="max-h-72">
        <CommandEmpty>{t("noMatch")}</CommandEmpty>
        <CommandGroup>
          {candidates.map((member) => {
            const on = chosen.has(member.userId), name = member.name ?? member.email;
            return <CommandItem key={member.userId} value={`${name} ${member.email}`} data-checked={on} aria-checked={on} disabled={busy} className="min-h-11 lg:min-h-9"
              data-liaison-candidate={member.email} onSelect={() => setChosen((current) => { const next = new Set(current); if (on) next.delete(member.userId); else next.add(member.userId); return next; })}>
              <UserAvatar name={name} className="size-8 border" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium break-words">{name}</span>
                <span className="text-muted-foreground truncate text-xs">{member.email}</span>
              </div>
              <Check aria-hidden="true" className={cn("size-4 text-foreground", !on && "invisible")} />
              <span className="sr-only">{on ? t("chosen") : t("notChosen")}</span>
            </CommandItem>;
          })}
        </CommandGroup>
      </CommandList>
    </Command>
    {error && <Alert variant="destructive" role="alert" data-liaison-error=""><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-muted-foreground text-xs" data-liaison-summary="">{names.length ? t("summary", { count: names.length, names: names.join(", ") }) : t("none")}</p>
      <Button type="button" className="max-lg:min-h-11" disabled={!changed || busy} onClick={() => void save()} data-liaisons-save="">{busy && <Spinner />}{t("save")}</Button>
    </div>
  </div>;
}
