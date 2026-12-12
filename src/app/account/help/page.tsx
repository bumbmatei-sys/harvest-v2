import { getTranslations } from "next-intl/server";
import { pageSession } from "@/server/page-session";
import { AccountScreen } from "@/components/account/account-screen";
import { HelpFaq } from "@/components/account/help-faq";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Help (FA-4): short answers about the free app. The prototype's message form waits for a decided support address, so there is none here. */
export default async function Help() {
  await pageSession("personal");
  const t = await getTranslations("AccountScreens");
  return <AccountScreen slot="help" title={t("help.title")} backHref="/account/welcome"><HelpFaq /></AccountScreen>;
}
