"use client";
import { Skeleton } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";
import { Settings2, Share2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { AccountsBoard, needsAttention } from "@/components/social/accounts-board";
import { announceAccountsChanged } from "@/components/social/accounts-changed";
import { PlatformLogo } from "@/components/social/platform-logo";
import { useSocialData } from "@/components/social/use-social-data";
import { socialApi, SocialApiError } from "@/lib/social/api";
import { platformLabels } from "@/lib/social/labels";
import { isSocialPlatform, platformCapabilities, socialPlatforms, type SocialPlatform } from "@/lib/social/platforms";

const postable = socialPlatforms.filter((value) => platformCapabilities[value].postTypes.post !== "unavailable");

/**
 * Connections, social media: one row per network the social integration can post to, "Connected" (or "Needs attention") or "Connect" before the chevron. A connected row opens that
 * network's account card (health, abilities, on/off) as `connections/social/<network>`. Linking an account is still the non-production test provider only
 * (`testCredential` set): its "Connect" row asks once and links, so there is no separate button and no field for a credential; without it a network that is
 * not connected shows "Not connected" and does nothing.
 */
export function SocialNetworks({ tenantId, testCredential, inbox, platform, onOpen }: { tenantId: string; testCredential?: string; inbox: boolean; platform: string | null; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), accounts = useTranslations("SocialPublish.accounts");
  const data = useSocialData(tenantId);
  const [linking, setLinking] = useState<SocialPlatform | null>(null);
  // The page behind the pop-up shows a newly connected account without a reload: said after linking, and again when this screen closes.
  useEffect(() => announceAccountsChanged, []);
  if (platform && isSocialPlatform(platform)) return <div className="max-w-xl" data-settings-screen={`connections/social/${platform}`}><AccountsBoard tenantId={tenantId} testConnect={false} testCredential="" platform={platform} embedded /></div>;
  // While it loads the screen has its shape already: the networks' rows, their state still to come.
  if (data.state === "loading") return <div className="max-w-xl" data-settings-screen="connections/social" aria-busy="true">
    <SettingsList groups={[{ id: "social", label: t("panels.socialMedia"), rows: postable.map((value): SettingsListRow => ({ id: value, icon: Share2, kind: "value",
      leading: <span className="st-tile"><PlatformLogo platform={value} className="size-[18px]" /></span>, label: platformLabels[value], valueNode: <Skeleton className="h-4 w-20" /> })) }]} /></div>;
  // Unavailable and failed states are the accounts board's own; it is the same data.
  if (data.state !== "ready") return <AccountsBoard tenantId={tenantId} testConnect={false} testCredential="" embedded />;
  const connected = new Set(data.connections.map((connection) => connection.platform));
  const troubled = new Set(data.connections.filter(needsAttention).map((connection) => connection.platform));
  const testing = testCredential !== undefined;
  const list: SettingsListRow[] = postable.map((value) => {
    const base = { id: value, icon: Share2, leading: <span className="st-tile"><PlatformLogo platform={value} className="size-[18px]" /></span>, label: platformLabels[value] };
    if (connected.has(value)) return { ...base, kind: "open", ...(troubled.has(value) ? { valueNode: <span className="font-medium text-destructive">{accounts("needsAttention")}</span> } : { value: t("panels.connectedValue") }), chevron: true, onSelect: () => onOpen(`connections/social/${value}`) };
    return testing ? { ...base, kind: "open", value: t("panels.connectValue"), chevron: true, onSelect: () => setLinking(value) } : { ...base, kind: "value", value: t("panels.notConnected") };
  });
  async function link(): Promise<string | void> {
    if (!linking || testCredential === undefined) return;
    try { await socialApi(tenantId).link({ provider: "fake", credential: testCredential, accountRef: `test-${linking}` }); data.reload(); setLinking(null); announceAccountsChanged(); }
    catch (cause) { return cause instanceof SocialApiError && cause.conflict ? accounts("alreadyLinked") : accounts("addFailed"); }
  }
  return <div className="flex max-w-xl flex-col gap-5">
    <SettingsList groups={[
      { id: "social", label: t("panels.socialMedia"), rows: list },
      ...(inbox ? [{ id: "inbox", rows: [{ id: "inbox-settings", kind: "link" as const, icon: Settings2, label: t("inboxSettings"), href: `/workspaces/${tenantId}/social/inbox?view=settings` }] }] : []),
    ]} />
    <ConfirmDialog tone="neutral" open={linking !== null} onOpenChange={(open) => { if (!open) setLinking(null); }} title={accounts("addTest")} description={accounts("addTestLead")}
      cancelLabel={accounts("cancel")} confirmLabel={accounts("addConfirm")} onConfirm={link} />
  </div>;
}
