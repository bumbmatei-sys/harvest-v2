import { getTranslations } from "next-intl/server";
import { pageSession } from "@/server/page-session";
import { AccountScreen } from "@/components/account/account-screen";
import { AppearancePanel } from "@/components/appearance-panel";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Appearance (FA-4): this browser's colour mode and theme, the same panel as the ministry app's Settings (no ministry theme here). */
export default async function Appearance() {
  await pageSession("personal");
  const t = await getTranslations("AccountScreens");
  return <AccountScreen slot="appearance" title={t("preferences.appearance")} backHref="/account/preferences">
    <AppearancePanel />
  </AccountScreen>;
}
