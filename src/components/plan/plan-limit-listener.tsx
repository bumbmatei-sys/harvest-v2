"use client";
import { useEffect, useState } from "react";
import { PlanLimitDialog } from "@/components/plan/plan-limit-dialog";
import { useSettings } from "@/components/settings/settings-context";
import { can } from "@/lib/permissions";
import { installPlanLimitObserver, planLimitEvent, type PlanLimitRefusal } from "@/lib/plan-limit";

/**
 * The one "Limit reached" handler: mounted once in the shell, it shows the dialog for any plan-limit refusal from any screen's API call. Owners get
 * See plans, which opens Settings > Plan and usage; everyone else is asked to tell an owner.
 */
export function PlanLimitListener({ canSeePlans, role }: { canSeePlans: boolean; role?: string }) {
  const settings = useSettings();
  const [refusal, setRefusal] = useState<PlanLimitRefusal | null>(null);
  useEffect(() => {
    installPlanLimitObserver();
    const show = (event: Event) => setRefusal((event as CustomEvent<PlanLimitRefusal>).detail);
    window.addEventListener(planLimitEvent, show);
    return () => window.removeEventListener(planLimitEvent, show);
  }, []);
  // "Remove" is offered only where removing frees room and this person may do it.
  const way = refusal?.meter === "socialAccounts" && can(role ?? "", "social:connect") ? { label: "removeAccount" as const, section: "connections" as const }
    : refusal?.meter === "seats" && can(role ?? "", "members:write") ? { label: "removeMember" as const, section: "members" as const } : null;
  const remove = way && settings ? { label: way.label, onRemove: () => { setRefusal(null); settings.open(way.section); } } : undefined;
  return <PlanLimitDialog refusal={refusal} canSeePlans={canSeePlans} remove={remove} onClose={() => setRefusal(null)}
    onSeePlans={() => { setRefusal(null); settings?.open("plan"); }} />;
}
