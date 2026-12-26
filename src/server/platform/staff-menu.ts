import { getTranslations } from "next-intl/server";
import { roleAllows, type StaffRole } from "../../lib/staff-roles";
import { bibleScreensEnabled } from "../bible-mode";
import { churchDirectoryListingEnabled } from "../church-directory";
import { communitiesEnabled } from "../communities-mode";
import { discoverGateOpen } from "../discover/gate";
import { helpEnabled } from "../help";
import { linkInBioEnabled } from "../link-in-bio-mode";
import { ministerDirectoryEnabled } from "../minister-profile";
import { totalsReportEnabled } from "./first-week";

/** The staff pages this role can open now, in the menu's order. Each entry follows its page's own rule; the list grants nothing. */
export async function staffMenu(role: StaffRole) {
  const help = await getTranslations("StaffHelp"), h = await getTranslations("Help"), pages = await getTranslations("PlatformHome.pages"), publish = roleAllows(role, "publish");
  return [
    { id: "listings", href: "/platform/discover", label: help("menu.listings"), open: discoverGateOpen() },
    { id: "churches", href: "/platform/churches", label: help("menu.churches"), open: publish && churchDirectoryListingEnabled() },
    { id: "reports", href: "/platform/communities", label: help("menu.reports"), open: communitiesEnabled() },
    { id: "giving", href: "/platform/giving", label: pages("giving"), open: linkInBioEnabled() },
    { id: "reading-plans", href: "/platform/reading-plans", label: pages("reading-plans"), open: bibleScreensEnabled() },
    { id: "directory", href: "/platform/directory", label: pages("directory"), open: publish && ministerDirectoryEnabled() },
    { id: "totals", href: "/platform/totals", label: pages("totals"), open: totalsReportEnabled() },
    { id: "help", href: "/platform/help", label: help("title"), open: helpEnabled() },
    { id: "issues", href: "/platform/help/issues", label: h("knownIssues"), open: helpEnabled() },
    { id: "news", href: "/platform/help/news", label: h("whatsNew"), open: helpEnabled() },
  ].filter((item) => item.open).map(({ id, href, label }) => ({ id, href, label }));
}
