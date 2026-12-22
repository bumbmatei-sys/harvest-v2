"use client";
import { Bell, Globe, Inbox, Mail, MessageCircle, MessageSquare, Network, Waypoints } from "lucide-react";
import { useTranslations } from "next-intl";
import { ChurchNetworkPanel } from "@/components/settings/church-network/church-network-panel";
import { ReferralLiaisonsPanel } from "@/components/settings/referral-liaisons-panel";
import { SocialNetworks } from "@/components/settings/screens/social-networks";
import { SettingsList } from "@/components/settings/settings-list";
import { useSoonRows } from "@/components/settings/soon-rows";
import type { SettingsShell } from "@/components/settings/settings-host";
import { can } from "@/lib/permissions";
import { connectionParts } from "@/lib/settings-sections";

/**
 * Connections, as the founder placed it (11 Dec 2026): the social accounts (for those who can connect them), then a Churches group whose rows open the Church network
 * (owners) and Referrals (owners and admins, while referrals are on) screens. Each screen answers only for the roles its routes serve.
 */
export function ConnectionsScreens({ shell, screen, item, onOpen }: { shell: SettingsShell & { tenantId: string }; screen: string | null; item?: string | null; onOpen: (key: string) => void }) {
  const list = useTranslations("SettingsDialog.screens"), intro = useTranslations("SettingsScreens.connections"), soon = useSoonRows(), parts = connectionParts(shell.role, shell.features);
  if (screen === "social" && item && parts.social) return <SocialNetworks tenantId={shell.tenantId} testCredential={shell.settings.socialTestCredential} inbox={false} platform={item ?? null} onOpen={onOpen} />;
  if (screen === "network" && parts.network) return <div className="max-w-xl" data-settings-screen="connections/network"><ChurchNetworkPanel tenantId={shell.tenantId} /></div>;
  if (screen === "referrals" && parts.referrals) return <div className="max-w-xl" data-settings-screen="connections/referrals"><ReferralLiaisonsPanel tenantId={shell.tenantId} />
    <SettingsList groups={[{ id: "preferences", rows: [...soon(Bell, ["referralNotifications"]), ...soon(Inbox, ["acceptReferrals"])] }]} /></div>;
  const churches = [
    ...(parts.network ? [{ id: "network", kind: "open" as const, icon: Network, label: list("connections/network"), onSelect: () => onOpen("connections/network") }] : []),
    ...(parts.referrals ? [{ id: "referrals", kind: "open" as const, icon: Waypoints, label: list("connections/referrals"), onSelect: () => onOpen("connections/referrals") }] : []),
  ];
  return <div className="flex max-w-xl flex-col gap-5" data-settings-screen="connections">
    <p className="st-intro" style={{ marginBottom: 0 }}>{intro("intro")}</p>
    {parts.social && <SocialNetworks tenantId={shell.tenantId} testCredential={shell.settings.socialTestCredential} inbox={can(shell.role ?? "", "social:inbox")} platform={null} onOpen={onOpen} />}
    <SettingsList groups={[
      { id: "productivity", label: intro("productivity"), rows: soon(Mail, ["mailAccount"]) },
      { id: "communication", label: intro("communication"), rows: [...soon(MessageCircle, ["whatsapp"]), ...soon(MessageSquare, ["sms"])] },
      { id: "website", label: intro("website"), rows: soon(Globe, ["customDomain", "externalWebsite"]) },
    ]} />
    {churches.length > 0 && <SettingsList groups={[{ id: "churches", label: list("connections/churches"), rows: churches }]} />}
  </div>;
}
