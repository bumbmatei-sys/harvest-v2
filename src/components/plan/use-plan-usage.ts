"use client";
import { useEffect, useState } from "react";
import type { PlanUsageView } from "@/lib/plan-usage";

export type PlanUsageState = { status: "loading" } | { status: "ready"; usage: PlanUsageView } | { status: "error" };

/** The open ministry's plan and usage (GET /api/workspaces/{tenantId}/plan), loaded on mount; `retry` asks again. Owners only (the route refuses others). */
export function usePlanUsage(tenantId: string) {
  const [state, setState] = useState<PlanUsageState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/workspaces/${tenantId}/plan`, { cache: "no-store", signal: controller.signal });
        const usage = response.ok ? (await response.json()) as PlanUsageView : null;
        if (!controller.signal.aborted) setState(usage ? { status: "ready", usage } : { status: "error" });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    })();
    return () => controller.abort();
  }, [tenantId, attempt]);
  const retry = () => { setState({ status: "loading" }); setAttempt((value) => value + 1); };
  return { state, retry };
}
