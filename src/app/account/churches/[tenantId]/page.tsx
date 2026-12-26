import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccountPhoneHeader } from "@/components/account/account-phone-header";
import { ChurchPage } from "@/components/churches/church-page";
import { RecordBackLink } from "@/components/crm/record-layout";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { churchPage, homeChurch } from "@/server/home-church";
import { optionalSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The free app's member shell (its rail on desktop) with the profile as one centred column; on phones a full screen under the back bar. */
export default async function Church({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!churchDirectoryListingEnabled()) notFound();
  const { tenantId } = await params, session = await optionalSession();
  // A link someone was sent: sign in (or up) and come straight back to this church.
  if (!session) redirect(`/sign-in?personal=1&next=${encodeURIComponent(`/account/churches/${tenantId}`)}`);
  const data = await churchPage(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError && error.status === 404) notFound(); throw error; });
  const current = await homeChurch(getDb(), session.user.id);
  const t = await getTranslations("ChurchPage"), screens = await getTranslations("AccountScreens"), brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="profile" brand={brand} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] lg:py-8">
    <div className="@container mx-auto w-full max-w-4xl" data-account-screen="church">
      <AccountPhoneHeader title={t("title")} backHref="/account/churches" backLabel={screens("back")} />
      <h1 className="sr-only">{t("title")}</h1>
      <div className="mb-2 max-lg:hidden"><RecordBackLink href="/account/churches" label={screens("back")} /></div>
      <ChurchPage data={data} currentHome={current} />
    </div>
  </DiscoverFrame>;
}
