"use client";
import { useEffect, useState } from "react";
import type { ClosingMinistry } from "@/components/ministry-closing/closing-ministries";
import type { SwitcherMinistry } from "@/lib/ministry-switcher";

/**
 * The person's own memberships for the personal app's switcher, asked when first needed. `ministries` is null until the list is known, so a slow or failed
 * request never reads as "no ministries"; `failed` says the request did not work and `retry` asks again.
 */
export function useMyMinistries(wanted: boolean) {
  const [ministries, setMinistries] = useState<SwitcherMinistry[] | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wanted || ministries) return;
    let live = true;
    fetch("/api/workspaces", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null).then((list: unknown) => {
      if (!live) return;
      if (Array.isArray(list)) setMinistries(list as SwitcherMinistry[]); else setFailed(true);
    });
    return () => { live = false; };
  }, [wanted, ministries, attempt]);
  // The closing ministries the person owns, listed under the open ones; a failed read lists none.
  const [closing, setClosing] = useState<ClosingMinistry[]>([]);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    fetch("/api/workspaces?closing=1", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null).then((list: unknown) => { if (live && Array.isArray(list)) setClosing(list as ClosingMinistry[]); });
    return () => { live = false; };
  }, [wanted]);
  return { ministries, closing, failed, retry: () => { setFailed(false); setAttempt((value) => value + 1); } };
}
