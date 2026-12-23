"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePlanRequest } from "./use-plan-request";

/** Keeping a plan for later. A visitor is sent to sign in and comes back. */
export function useSavedPlans(initial: readonly string[], signedIn: boolean) {
  const router = useRouter(), { send } = usePlanRequest();
  const [saved, setSaved] = useState(() => new Set(initial));
  async function toggle(planId: string) {
    if (!signedIn) { router.push(`/sign-in?next=${encodeURIComponent(`/bible/plans/${planId}`)}`); return; }
    const next = !saved.has(planId);
    if (!await send(`/api/account/reading-plans/${planId}/saved`, next ? "PUT" : "DELETE")) return;
    setSaved((now) => { const set = new Set(now); if (next) set.add(planId); else set.delete(planId); return set; });
  }
  return { saved, toggle };
}
