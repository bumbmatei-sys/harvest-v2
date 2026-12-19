import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyResources } from "@/server/my-resources";
import { pageSession } from "@/server/page-session";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { DownloadsList } from "@/components/library/downloads-list";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/**
 * Library > Downloads (Harvest Mobile FA-7): the copies saved on this device (browser Cache Storage, read in the browser). The server only hands over
 * which resources the person can still open, so copies of anything they lost access to are deleted.
 */
export default async function MyDownloads() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("Library");
  const available = (await listMyResources(getDb(), session.user.id)).map((resource) => resource.key);
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), tab: "library", page: "downloads", signedIn: true, name: session.user.name, returnTo: "/account/downloads" };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-4 lg:max-w-3xl">
      <h1 className="text-page-title font-semibold tracking-tight">{t("downloadsTitle")}</h1>
      <DownloadsList available={available} user={session.user.id} />
    </div>
  </DiscoverFrame>;
}
