/* Built to the founder's drawing (docs/design/reference/missing-screens, screens-3 "approve") from the shared drawer, settings list and avatar. No kit code. Notes: docs/ui-sources/send-for-approval.md. */
"use client";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ShieldCheck } from "lucide-react";
import { ResponsivePanel } from "@/components/responsive-panel";
import { SettingsList } from "@/components/settings/settings-list";
import UserAvatar from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { socialApi, type ApprovalRule } from "@/lib/social/api";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** The drawing's soft circles behind the initials, blue then green. */
const circles = ["*:data-[slot=avatar-fallback]:bg-[color-mix(in_srgb,var(--hv-tile-blue)_22%,var(--card))]", "*:data-[slot=avatar-fallback]:bg-[color-mix(in_srgb,var(--hv-tile-green)_24%,var(--card))]"];
const circle = "size-11 shrink-0 *:data-[slot=avatar-fallback]:text-[15px] *:data-[slot=avatar-fallback]:font-semibold *:data-[slot=avatar-fallback]:text-foreground";

/** The ministry's approval rule and who can say yes. Null until read, and for someone who may not use approvals. */
export function useApprovalRule(tenantId: string) {
  const api = useMemo(() => socialApi(tenantId), [tenantId]);
  const [rule, setRule] = useState<ApprovalRule | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api.approvalRule(controller.signal).then(setRule).catch(() => undefined);
    return () => controller.abort();
  }, [api]);
  return { rule, setRule };
}

export function SendForApprovalPanel({ approvers, onClose, onSend }: {
  approvers: ApprovalRule["approvers"]; onClose: () => void; /** An error sentence, or nothing when it was sent. */ onSend: () => Promise<string | null>;
}) {
  const t = useTranslations("SocialPublish.approval");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function send() {
    setBusy(true); setError("");
    const problem = await onSend();
    setBusy(false);
    if (problem) setError(problem);
  }
  return <ResponsivePanel open onOpenChange={(open) => { if (!open) onClose(); }} title={t("send")} name="data-approval-panel" busy={busy} plainFooter fit quietFocus
    footer={approvers.length > 0 ? <div className="px-1 pb-1"><Button type="button" data-round="" className="h-12 w-full rounded-full text-base" aria-disabled={busy || undefined}
      onClick={() => { if (!busy) void send(); }}>{busy && <Spinner />}{t("send")}</Button></div> : undefined}>
    <div className="px-1">
      {approvers.length > 0 && <ul className="m-0 list-none divide-y divide-foreground/10 overflow-hidden rounded-[18px] bg-muted p-0">
        {approvers.map((person, index) => <li key={person.id} className="flex min-h-14 items-center gap-3 px-4 py-2" data-testid="approver">
          <UserAvatar name={person.name} className={cn(circle, circles[index % circles.length])} />
          <span className="min-w-0"><span className="block truncate text-[15px] font-semibold">{person.name || t("teammate")}</span><span className="block text-xs text-muted-foreground">{t("canApprove")}</span></span>
        </li>)}
      </ul>}
      <p className="mt-3.5 mb-1 px-2.5 text-center text-sm text-muted-foreground" data-testid="approval-waits">{approvers.length === 0 ? t("nobody") : approvers.length === 1 ? t("waitsOne", { name: approvers[0].name || t("teammate") }) : t("waits")}</p>
      {error && <p className="px-2 text-center text-sm text-destructive" role="alert">{error}</p>}
    </div>
  </ResponsivePanel>;
}

/** The owner's switch: whether a post needs a yes before it goes out. Nobody else sees it. */
export function ApprovalSetting({ tenantId }: { tenantId: string }) {
  const t = useTranslations("SocialPublish.approval"), api = useMemo(() => socialApi(tenantId), [tenantId]);
  const { rule, setRule } = useApprovalRule(tenantId);
  const [busy, setBusy] = useState(false);
  if (!rule?.canChange) return null;
  async function change(required: boolean) {
    if (!rule) return;
    setBusy(true);
    try {
      const { settings } = await api.saveApprovalRule({ mode: required ? "required" : "off", selfApproval: rule.settings.selfApproval, version: rule.settings.version });
      setRule({ ...rule, settings });
    } catch { notify.error(t("settingFailed")); void api.approvalRule().then(setRule).catch(() => undefined); }
    finally { setBusy(false); }
  }
  return <div data-testid="approval-setting"><SettingsList groups={[{ id: "approval", rows: [{ id: "approval", kind: "switch", icon: ShieldCheck, label: t("setting"), checked: rule.settings.mode === "required", disabled: busy, onCheckedChange: (value) => void change(value) }] }]} /></div>;
}
