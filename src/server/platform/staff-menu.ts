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

/** The staff pages this role can open now, in the drawing's order (harvest-team `dhome`). Each entry follows its page's own rule; the list grants nothing. */
export async function staffMenu(role: StaffRole) {
  const screens = await getTranslations("StaffScreens.menu"), help = await getTranslations("StaffHelp"), h = await getTranslations("Help"), pages = await getTranslations("PlatformHome.pages"), publish = roleAllows(role, "publish");
  return [
    { id: "home", href: "/platform/home", label: screens("home"), open: true },
    { id: "help", href: "/platform/help", label: help("title"), open: helpEnabled() },
    { id: "reports", href: "/platform/communities", label: help("menu.reports"), open: communitiesEnabled() },
    { id: "listings", href: "/platform/discover", label: help("menu.listings"), open: discoverGateOpen() },
    { id: "giving", href: "/platform/giving", label: pages("giving"), open: linkInBioEnabled() },
    { id: "reading-plans", href: "/platform/reading-plans", label: pages("reading-plans"), open: bibleScreensEnabled() },
    { id: "directory", href: "/platform/directory", label: pages("directory"), open: publish && ministerDirectoryEnabled() },
    { id: "churches", href: "/platform/churches", label: help("menu.churches"), open: publish && churchDirectoryListingEnabled() },
    { id: "ministries", href: "/platform/ministries", label: screens("ministries"), open: true },
    { id: "totals", href: "/platform/totals", label: pages("totals"), open: totalsReportEnabled() },
    { id: "news", href: "/platform/help/news", label: h("whatsNew"), open: helpEnabled() },
    { id: "issues", href: "/platform/help/issues", label: h("knownIssues"), open: helpEnabled() },
    { id: "team", href: "/platform/team", label: screens("team"), open: roleAllows(role, "team") },
    { id: "history", href: "/platform/history", label: screens("history"), open: publish },
  ].filter((item) => item.open).map(({ id, href, label }) => ({ id, href, label }));
}
