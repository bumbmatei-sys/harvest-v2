/** Reuse only: drawn as a checkbox item in the member row menu (editor-members.tsx). M20, founder approval of the mobile kit lists 11 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";

/**
 * M20: whether a moderator answers the community's support conversations (owners and admins always do). Saves at once through the support route's
 * permission action; the server checks the caller is a community owner or admin and that the person is an active moderator.
 */
export function useSupportAccess(slug: string, userId: string, initial: boolean) {
  const t = useTranslations("CommunitySupport");
  const [on, setOn] = useState(initial), [busy, setBusy] = useState(false);
  async function change(enabled: boolean) {
    setBusy(true); setOn(enabled);
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/chat/support`, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "permission", userId, enabled }) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { setOn(!enabled); notify.error(t("permissionFailed")); }
  }
  return { on, busy, change };
}
