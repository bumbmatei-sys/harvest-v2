/** Reuse only: a list-block2 row through the shared SettingsList (approved 2026-12-05) that opens the shared ConfirmDialog (alert-dialog1, approved 2026-11-16). Founder approval 11 Dec 2026, no new kit items. Local notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ShieldCheck } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { SettingsListRow } from "@/components/settings/settings-list";
import { authClient } from "@/lib/auth-client";
import { signOut } from "@/lib/sign-out";

/**
 * "Sign out everywhere": a destructive Settings row and its confirmation. Confirming ends every session of the person (this one too) through the
 * auth route's revoke-sessions endpoint, then goes to the sign-in page. A failure keeps the dialog open with an error and the person where they are.
 * Unsent check-ins on this device are asked about first, as with Sign out.
 */
export function useSignOutEverywhere(): { row: SettingsListRow; dialog: React.ReactNode } {
  const t = useTranslations("SettingsDialog.signOutEverywhere"), router = useRouter();
  const [open, setOpen] = useState(false);
  async function confirm() {
    const result = await signOut(() => authClient.revokeSessions());
    if (result === null) return;
    if (result.error) return t("failed");
    router.replace("/sign-in"); router.refresh();
  }
  return {
    row: { id: "sign-out-everywhere", kind: "open", icon: ShieldCheck, label: t("row"), destructive: true, chevron: true, onSelect: () => setOpen(true) },
    dialog: <ConfirmDialog open={open} onOpenChange={setOpen} title={t("title")} confirmLabel={t("confirm")} cancelLabel={t("cancel")} busyLabel={t("busy")} failedLabel={t("failed")} onConfirm={confirm} />,
  };
}
