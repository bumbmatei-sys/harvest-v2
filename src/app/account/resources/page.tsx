import { PageTitle } from "@/components/shell/page-chips";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyResources } from "@/server/my-resources";
import { pageSession } from "@/server/page-session";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { LibraryList } from "@/components/library/library-list";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("resources") }; }

/** Library > Resources (Harvest Mobile FA-7): the files of the signed-in person's own courses and downloads, across ministries. */
export default async function MyResources({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("Library");
  const resources = await listMyResources(getDb(), session.user.id), show = (await searchParams).show === "downloads" ? "downloads" : "all";
  const create = unifiedNavEnabled() ? await freeCreateOptions(getDb(), session.user.id) : undefined;
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "resources", signedIn: true, name: session.user.name, returnTo: "/account/resources", create };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="lg:space-y-4" data-account-screen="resources">
      <PageTitle pair="library" current="resources" />
      <h1 className="sr-only lg:hidden">{t("resourcesTitle")}</h1>
      <LibraryList resources={resources} user={session.user.id} initial={show} />
    </div>
  </DiscoverFrame>;
}
