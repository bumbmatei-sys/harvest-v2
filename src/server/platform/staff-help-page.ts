import "server-only";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import type { StaffMenuItem } from "@/components/platform/staff-side-menu";
import { roleAllows } from "@/lib/staff-roles";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { communitiesEnabled } from "@/server/communities-mode";
import { discoverGateOpen } from "@/server/discover/gate";
import { helpEnabled } from "@/server/help";
import { optionalSession } from "@/server/page-session";
import { staffRole } from "@/server/platform/staff";

/**
 * What the three staff Help pages share: Harvest staff only (everyone else gets the neutral 404) and the side menu, each entry under its page's own rule.
 * The menu grants nothing: every page and route checks again.
 */
export async function staffHelpPage() {
  if (!helpEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  if (!session) notFound();
  const role = await staffRole(getDb(), session.user.id).catch(() => null);
  if (!role) notFound();
  const t = await getTranslations("StaffHelp"), h = await getTranslations("Help"), publish = roleAllows(role, "publish");
  const items: StaffMenuItem[] = [
    { id: "listings", href: "/platform/discover", label: t("menu.listings"), open: discoverGateOpen() },
    { id: "churches", href: "/platform/churches", label: t("menu.churches"), open: publish && churchDirectoryListingEnabled() },
    { id: "reports", href: "/platform/communities", label: t("menu.reports"), open: communitiesEnabled() },
    { id: "help", href: "/platform/help", label: t("title"), open: true },
    { id: "issues", href: "/platform/help/issues", label: h("knownIssues"), open: true },
    { id: "news", href: "/platform/help/news", label: h("whatsNew"), open: true },
  ].filter((item) => item.open).map(({ id, href, label }) => ({ id, href, label }));
  return { publish, frame: { name: t("role"), skip: t("skip"), items } };
}
