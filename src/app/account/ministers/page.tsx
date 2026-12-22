import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccountPhoneHeader } from "@/components/account/account-phone-header";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { DirectorySwitch } from "@/components/directory-switch";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { MinisterDirectory } from "@/components/ministers/minister-directory";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Public minister profiles, for a signed-in person. */
export default async function Ministers() {
  if (!ministerDirectoryEnabled()) notFound();
  await pageSession("personal");
  const t = await getTranslations("Ministers"), screens = await getTranslations("AccountScreens");
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="home" brand={brand} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] lg:py-8">
    <div className="mx-auto w-full max-w-5xl space-y-4" data-account-screen="ministers">
      <AccountPhoneHeader title={t("title")} backHref="/account/welcome" backLabel={screens("back")} />
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
      {churchDirectoryListingEnabled() && <DirectorySwitch current="ministers" />}
      <MinisterDirectory base="/api/account/ministers" signInHref="/sign-in?personal=1" fill={churchDirectoryListingEnabled() ? "lg:-mb-8 lg:min-h-[calc(100dvh-10.75rem)]" : "lg:-mb-8 lg:min-h-[calc(100dvh-6.75rem)]"} />
    </div>
  </DiscoverFrame>;
}
