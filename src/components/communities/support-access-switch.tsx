/** Reuse only: the shared Switch and Label (list-block3 switch rows, approved 2026-11-27). M20, founder approval of the mobile kit lists 11 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { notify } from "@/lib/toast";

/**
 * M20: whether a moderator answers the community's support conversations (owners and admins always do). Saves at once through the support route's
 * permission action; the server checks the caller is a community owner or admin and that the person is an active moderator.
 */
export function SupportAccessSwitch({ slug, userId, name, initial }: { slug: string; userId: string; name: string; initial: boolean }) {
  const t = useTranslations("CommunitySupport"), id = useId();
  const [on, setOn] = useState(initial), [busy, setBusy] = useState(false);
  async function change(enabled: boolean) {
    setBusy(true); setOn(enabled);
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/chat/support`, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "permission", userId, enabled }) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { setOn(!enabled); notify.error(t("permissionFailed")); }
  }
  return <Label htmlFor={id} className="flex min-h-11 items-center justify-end gap-2 font-normal" data-support-access={userId}>
    <span className="text-sm">{t("supportAccess")}</span><span className="sr-only">{name}</span>
    <Switch id={id} checked={on} disabled={busy} onCheckedChange={(value) => void change(value)} />
  </Label>;
}
