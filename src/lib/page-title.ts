import { getTranslations } from "next-intl/server";

/** The browser tab's title of a page that names no record: "Planner · Harvest". */
export async function pageTitle(page: "communities" | "socialDashboard" | "planner" | "compose" | "inbox" | "autoDm" | "accounts" | "analytics" | "events" | "newEvent" | "services" | "livestream"
  | "welcome" | "profile" | "calendar" | "myEvents" | "notes" | "prayer" | "learning" | "myCommunities" | "churches" | "connect" | "serving" | "activity" | "resources" | "saved" | "bible" | "plans" | "signIn") {
  const t = await getTranslations("PageTitles");
  return t("title", { page: t(`pages.${page}`) });
}
