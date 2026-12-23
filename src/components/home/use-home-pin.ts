"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { HomePinKind } from "@/lib/home-pins";
import { notify } from "@/lib/toast";

/** The "Pin to Home" / "Unpin from Home" action of one record, with an Undo toast. `label` and `toggle` go on the record's ••• item. */
export function useHomePin(tenantId: string, kind: HomePinKind, id: string, initial: boolean) {
  const t = useTranslations("ComponentsAppShell"), router = useRouter();
  const [pinned, setPinned] = useState(initial), [busy, setBusy] = useState(false);
  async function set(next: boolean, undo: boolean) {
    setBusy(true); setPinned(next);
    const response = await fetch(`/api/workspaces/${tenantId}/home-pins`, { method: next ? "PUT" : "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, id }) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      setPinned(!next);
      const body = await response?.json().catch(() => null) as { error?: string } | null;
      notify.error(body?.error ?? t("pinFailed"));
      return;
    }
    router.refresh();
    // The toast whose Undo was tapped is closing: the answer needs its own id, or it would close with it.
    notify.success(t(next ? "pinnedToHome" : "unpinnedFromHome"), { id: undo ? "home-pin" : "home-pin-undone", action: undo ? { label: t("pinUndo"), onClick: () => void set(!next, false) } : undefined });
  }
  return { pinned, busy, label: t(pinned ? "unpinHome" : "pinHome"), toggle: () => void set(!pinned, true) };
}
