import { Mail } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { supportEmail } from "@/lib/support";
import { pageSession } from "@/server/page-session";
import { AccountScreen } from "@/components/account/account-screen";
import { HelpFaq } from "@/components/account/help-faq";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Help (FA-4): short answers about the free app and the support address as an email link. There is no message form: sending stays off. */
export default async function Help() {
  await pageSession("personal");
  const t = await getTranslations("AccountScreens"), email = supportEmail();
  return <AccountScreen slot="help" title={t("help.title")} backHref="/account/welcome">
    <HelpFaq />
    {email && <Button asChild variant="outline" className="mt-3 min-h-11 w-full"><a href={`mailto:${email}`} data-support-email=""><Mail aria-hidden="true" />{email}</a></Button>}
  </AccountScreen>;
}
