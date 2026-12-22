import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccountPhoneHeader } from "@/components/account/account-phone-header";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { ReceivedInvitations } from "@/components/ministers/invitations";
import { MinisterProfileForm } from "@/components/ministers/minister-profile-form";
import { getDb } from "@/db/client";
import { getMinisterProfile, ministerDirectoryEnabled } from "@/server/minister-profile";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The person's own minister profile (opt-in). Closed wherever the ministers directory is closed. */
export default async function MinisterProfilePage() {
  if (!ministerDirectoryEnabled()) notFound();
  const session = await pageSession("personal");
  const { profile } = await getMinisterProfile(getDb(), session.user.id);
  const t = await getTranslations("MinisterProfile"), screens = await getTranslations("AccountScreens");
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="profile" brand={brand} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] lg:py-8">
    <div className="mx-auto w-full max-w-xl space-y-4" data-account-screen="minister">
      <AccountPhoneHeader title={t("title")} backHref="/account/profile" backLabel={screens("back")} />
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
      <ReceivedInvitations />
      <MinisterProfileForm initial={profile} name={session.user.name} photo={session.user.image ?? null} today={new Date().toISOString().slice(0, 10)} />
    </div>
  </DiscoverFrame>;
}
