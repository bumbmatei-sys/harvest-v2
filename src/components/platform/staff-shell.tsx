import "server-only";
import { getTranslations } from "next-intl/server";
import { StaffSideFrame } from "@/components/platform/staff-side-frame";
import type { StaffMenuItem } from "@/components/platform/staff-side-menu";
import { getDb } from "@/db/client";
import { roleAllows } from "@/lib/staff-roles";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { communitiesEnabled } from "@/server/communities-mode";
import { discoverGateOpen } from "@/server/discover/gate";
import { helpEnabled } from "@/server/help";
import { optionalSession } from "@/server/page-session";
import { staffRole } from "@/server/platform/staff";

/**
 * The staff side menu around the staff pages that have it (each folder's layout renders this). Each entry follows its page's own rule; the menu grants nothing:
 * every page and route checks again, and for anyone who is not staff the page's neutral 404 stands alone.
 */
export async function StaffShell({ children }: { children: React.ReactNode }) {
  const session = await optionalSession().catch(() => null);
  const role = session ? await staffRole(getDb(), session.user.id).catch(() => null) : null;
  if (!role) return children;
  const t = await getTranslations("StaffHelp"), h = await getTranslations("Help"), publish = roleAllows(role, "publish");
  const items: StaffMenuItem[] = [
    { id: "listings", href: "/platform/discover", label: t("menu.listings"), open: discoverGateOpen() },
    { id: "churches", href: "/platform/churches", label: t("menu.churches"), open: publish && churchDirectoryListingEnabled() },
    { id: "reports", href: "/platform/communities", label: t("menu.reports"), open: communitiesEnabled() },
    { id: "help", href: "/platform/help", label: t("title"), open: helpEnabled() },
    { id: "issues", href: "/platform/help/issues", label: h("knownIssues"), open: helpEnabled() },
    { id: "news", href: "/platform/help/news", label: h("whatsNew"), open: helpEnabled() },
  ].filter((item) => item.open).map(({ id, href, label }) => ({ id, href, label }));
  return <StaffSideFrame name={t("role")} skip={t("skip")} items={items}>{children}</StaffSideFrame>;
}
