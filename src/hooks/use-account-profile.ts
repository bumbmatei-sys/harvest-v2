"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import type { AccountProfile } from "@/server/account-profile";

type Editable = Pick<AccountProfile, "name" | "locale" | "cityRegion" | "country" | "bio" | "timeZone">;
export type AccountProfileState = { status: "loading" } | { status: "error" } | { status: "ready"; profile: AccountProfile };
const blank = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/**
 * The signed-in person's account profile for the Settings screens: loaded once, edited in place and autosaved on the existing PUT route, which replaces the
 * whole editable set, so each save sends the latest full values (a screen changes only its own fields). An empty text clears the field; the name cannot be empty.
 */
export function useAccountProfile() {
  const router = useRouter(), [state, setState] = useState<AccountProfileState>({ status: "loading" }), [attempt, setAttempt] = useState(0);
  const latest = useRef<AccountProfile | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/account/profile", { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!response.ok) { setState({ status: "error" }); return; }
        const profile = await response.json() as AccountProfile;
        latest.current = profile;
        setState({ status: "ready", profile });
      } catch { if (!controller.signal.aborted) setState({ status: "error" }); }
    })();
    return () => controller.abort();
  }, [attempt]);
  const auto = useSettingsAutosave<Editable>(async (body) => {
    const response = await fetch("/api/account/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true });
    if (response.status === 401) { router.replace("/sign-in?personal=1"); return true; }
    if (response.ok) router.refresh();
    return response.ok;
  });
  const change = useCallback((patch: Partial<Editable>, immediate = false) => {
    const current = latest.current;
    if (!current) return;
    const next = { ...current, ...patch };
    latest.current = next;
    setState({ status: "ready", profile: next });
    const name = next.name.trim();
    if (!name) return;
    auto.schedule({ name, locale: next.locale, cityRegion: blank(next.cityRegion), country: blank(next.country), bio: blank(next.bio), timeZone: next.timeZone });
    if (immediate) auto.flush();
  }, [auto]);
  return { state, change, flush: auto.flush, saving: auto.state, retry: () => { setState({ status: "loading" }); setAttempt((value) => value + 1); } };
}
