"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { PhoneNavigation, PhoneTab } from "@/lib/navigation";
import { compactKey, nextOverlay, resolveCompactPhone, type CompactId, type CompactOverlay } from "@/lib/compact-phone-navigation";

export type CompactPhoneProps = { userId: string; nav: PhoneNavigation; routeKey: string } & (
  { mode: "personal"; search: readonly PhoneTab[] } | { mode: "ministry"; tenantId: string }
);

const subscribe = () => () => {};
const client = () => true;
const server = () => false;

function read(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

/** Opt-in adapter for the existing PhoneDock. Pass a route key that also changes for query-driven views. */
export function useCompactPhoneNavigation(props: CompactPhoneProps) {
  const key = compactKey(props);
  const view = JSON.stringify([key, props.routeKey]);
  const [memory, setMemory] = useState<{ key: string; raw: string | null } | null>(null);
  const [panel, setPanel] = useState<{ view: string; value: CompactOverlay } | null>(null);
  const hydrated = useSyncExternalStore(subscribe, client, server);
  const ready = hydrated && memory?.key === key;
  if (hydrated && !ready) setMemory({ key, raw: props.userId ? read(key) : null });
  if (panel && panel.view !== view) setPanel(null);
  const raw = ready ? memory.raw : null;
  const model = resolveCompactPhone(props, raw);
  const current = model.current?.id, nextRaw = model.nextRaw;

  if (ready && current && raw !== nextRaw) setMemory({ key, raw: nextRaw });
  useEffect(() => {
    if (!props.userId || !ready || !raw || raw !== nextRaw) return;
    try { window.localStorage.setItem(key, raw); } catch { /* Keep in-memory navigation usable. */ }
  }, [props.userId, ready, key, raw, nextRaw]);

  function toggleFavorite(id: CompactId) {
    if (!ready || ![...model.fixed, ...model.tools].some(group => group.id === id)) return;
    const ids = model.favorites.map(group => group.id);
    const favorites = ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
    setMemory({ key, raw: JSON.stringify({ last: model.selected?.id, favorites }) });
  }
  const overlay = panel?.view === view && model.dock ? panel.value : "closed";
  function dispatch(action: Parameters<typeof nextOverlay>[1]) {
    if (action === "create" && !model.create.length) return;
    setPanel({ view, value: nextOverlay(overlay, action) });
  }
  return { ...model, ready, overlay, dispatch, toggleFavorite };
}
