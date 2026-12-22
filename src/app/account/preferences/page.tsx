import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { getAccountProfile } from "@/server/account-profile";
import { syntheticIntakeEnabled } from "@/server/connect-intake-mode";
import { pageSession } from "@/server/page-session";
import { eventsEnabled } from "@/server/events-mode";
import { preferredLanguages, type PreferredLanguage } from "@/i18n/locale";
import { AccountScreen } from "@/components/account/account-screen";
import { PreferencesHub } from "@/components/account/preferences-hub";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Preferences (FA-4): the personal account's existing settings as one phone list. Desktop shows the same list in the member shell. */
export default async function Preferences() {
  const session = await pageSession("personal"), profile = await getAccountProfile(getDb(), session.user.id);
  const t = await getTranslations("AccountScreens"), languages = await getTranslations("Profile"), account = await getTranslations("AccountProfile");
  const language = (preferredLanguages as readonly string[]).includes(profile.locale ?? "") ? languages(`languages.${profile.locale as PreferredLanguage}`) : account("automatic");
  return <AccountScreen slot="preferences" title={t("preferences.title")} desktopTitle={t("preferences.groupSettings")} backHref="/account/welcome">
    <PreferencesHub email={profile.email} language={language} rights={syntheticIntakeEnabled()} calendar={eventsEnabled()} />
  </AccountScreen>;
}
