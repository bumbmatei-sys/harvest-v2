"use client";
import { heldFetch, pageHeaders } from "@/lib/session-held";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import { theirSave } from "@/lib/their-save";
import { settle, threeWay } from "@/lib/three-way";
import type { AccountProfile } from "@/server/account-profile";

type Editable = Pick<AccountProfile, "name" | "locale" | "cityRegion" | "country" | "bio" | "timeZone">;
export type AccountProfileState = { status: "loading" } | { status: "error" } | { status: "ready"; profile: AccountProfile };
const blank = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);
const editable = ({ name, locale, cityRegion, country, bio, timeZone }: Editable): Editable =>
  ({ name: name.trim(), locale, cityRegion: blank(cityRegion), country: blank(country), bio: blank(bio), timeZone });

/**
 * The signed-in person's account profile for the Settings screens: loaded once, edited in place and autosaved on the existing PUT route. Each save names what
 * it started from, so a field this screen did not change keeps what another device saved; a field changed on both asks (`clash`).
 * An empty text clears the field; the name cannot be empty.
 */
export function useAccountProfile() {
  const router = useRouter(), [state, setState] = useState<AccountProfileState>({ status: "loading" }), [attempt, setAttempt] = useState(0);
  const latest = useRef<AccountProfile | null>(null);
  // What the server last confirmed: the start of the next save.
  const base = useRef<Editable | null>(null);
  const [theirs, setTheirs] = useState<{ values: Editable; both: (keyof Editable)[] } | null>(null);
  // Saves with no answer yet (on their way, or the answer was lost), and the order of answers: one that comes after a newer save's success says nothing.
  const unanswered = useRef<Editable[]>([]), made = useRef(0), answered = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/account/profile", { cache: "no-store", headers: pageHeaders(), signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!response.ok) { setState({ status: "error" }); return; }
        const profile = await response.json() as AccountProfile;
        latest.current = profile;
        base.current = editable(profile);
        setState({ status: "ready", profile });
      } catch { if (!controller.signal.aborted) setState({ status: "error" }); }
    })();
    return () => controller.abort();
  }, [attempt]);
  const show = useCallback((patch: Partial<Editable>) => {
    const next = { ...latest.current!, ...patch };
    latest.current = next;
    setState({ status: "ready", profile: next });
  }, []);
  // The body is read when it is sent, not when it was typed: an answer in between may have brought another device's values.
  const auto = useSettingsAutosave<true>(async () => {
    const body = editable(latest.current!);
    if (!body.name) body.name = base.current!.name;
    const order = ++made.current, pending = unanswered.current.slice(-20);
    unanswered.current.push(body);
    const { response, leave } = await heldFetch("/api/account/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, was: base.current, ...(pending.length ? { pending } : {}) }), keepalive: true });
    if (leave) { router.replace("/sign-in?personal=1"); return true; }
    if (order < answered.current) return true;
    if (!response.ok) {
      // Refused: this one is certainly not stored.
      if (response.status < 500) unanswered.current = unanswered.current.filter((earlier) => earlier !== body);
      const answer = await response.json().catch(() => ({})) as { details?: Record<string, unknown> };
      const values = theirSave<Editable>({ status: response.status, details: answer.details });
      setTheirs(values && { values, both: threeWay<Editable>(base.current!, editable(latest.current!), values).clashes });
      return false;
    }
    answered.current = order;
    unanswered.current = [];
    const saved = editable(await response.json() as AccountProfile), now = editable(latest.current!);
    base.current = saved;
    setTheirs(null);
    // A field still as it was sent takes what is stored; one typed in since keeps the typing.
    show(Object.fromEntries((Object.keys(body) as (keyof Editable)[]).filter((key) => now[key] === body[key] && saved[key] !== body[key]).map((key) => [key, saved[key]])));
    router.refresh();
    return true;
  });
  const change = useCallback((patch: Partial<Editable>, immediate = false) => {
    if (!latest.current) return;
    show(patch);
    // An empty name is never sent (the stored one stays), and it holds nothing else back.
    auto.schedule(true);
    if (immediate) auto.flush();
  }, [auto, show]);
  /** Both changed the same field. Theirs stays everywhere this screen changed nothing; the choice is only about the fields both changed. */
  const choose = useCallback((keep: "mine" | "theirs") => {
    if (!theirs || !latest.current || !base.current) return;
    const value = settle<Editable>(base.current, editable(latest.current), theirs.values, keep);
    base.current = theirs.values;
    setTheirs(null);
    show(value);
    auto.schedule(true);
    auto.flush();
  }, [auto, show, theirs]);
  // Never a tick while the name on the screen is not the one stored.
  const nameMissing = state.status === "ready" && !state.profile.name.trim();
  const saving = nameMissing && auto.state !== "error" ? "incomplete" as const : auto.state;
  return { state, change, flush: auto.flush, saving, nameMissing, clash: theirs ? { choose, ...theirs } : null, retry: () => { setState({ status: "loading" }); setAttempt((value) => value + 1); } };
}
