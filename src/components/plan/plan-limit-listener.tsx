"use client";
import { useEffect, useState } from "react";
import { PlanLimitDialog } from "@/components/plan/plan-limit-dialog";
import { useSettings } from "@/components/settings/settings-context";
import { installPlanLimitObserver, planLimitEvent, type PlanLimitRefusal } from "@/lib/plan-limit";

/**
 * The one "Limit reached" handler: mounted once in the shell, it shows the dialog for any plan-limit refusal from any screen's API call. Owners get
 * See plans, which opens Settings > Plan and usage; everyone else is asked to tell an owner.
 */
export function PlanLimitListener({ canSeePlans }: { canSeePlans: boolean }) {
  const settings = useSettings();
  const [refusal, setRefusal] = useState<PlanLimitRefusal | null>(null);
  useEffect(() => {
    installPlanLimitObserver();
    const show = (event: Event) => setRefusal((event as CustomEvent<PlanLimitRefusal>).detail);
    window.addEventListener(planLimitEvent, show);
    return () => window.removeEventListener(planLimitEvent, show);
  }, []);
  return <PlanLimitDialog refusal={refusal} canSeePlans={canSeePlans} onClose={() => setRefusal(null)}
    onSeePlans={() => { setRefusal(null); settings?.open("plan"); }} />;
}
