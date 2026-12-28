/** Reuse only: a list-block3 switch row through the shared SettingsList (approved 2026-12-05). M20, founder approval of the mobile kit lists 11 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link2 } from "lucide-react";
import { SettingsList } from "@/components/settings/settings-list";
import { notify } from "@/lib/toast";

/**
 * M20: Member invite links on or off for a published community. Saves at once (not with the editor's draft); turning it off revokes every member's link.
 * The server allows it for the community's owners and admins only.
 */
export function MemberInviteSetting({ slug, initial, disabled }: { slug: string; initial: boolean; disabled: boolean }) {
  const t = useTranslations("CommunityEditor"), [on, setOn] = useState(initial), [busy, setBusy] = useState(false);
  async function change(enabled: boolean) {
    setBusy(true); setOn(enabled);
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/member-invite`, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { setOn(!enabled); notify.error(t("memberInvitesFailed")); }
  }
  return <div data-member-invite-setting="">
    <SettingsList className="[&_[data-slot=card]]:rounded-[18px] [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:bg-[var(--hv-field)] [&_[data-slot=card]]:shadow-none" groups={[{ id: "member-invites", rows: [{ id: "member-invites", kind: "switch", icon: Link2, label: t("memberInvites"), checked: on, disabled: disabled || busy, onCheckedChange: (value) => void change(value) }] }]} />
  </div>;
}
