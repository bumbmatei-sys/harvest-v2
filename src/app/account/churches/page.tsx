import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { pageSession } from "@/server/page-session";
import { followedMinistries } from "@/server/follows";
import { listChurches } from "@/server/personal-churches";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { DirectorySwitch } from "@/components/directory-switch";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { ChurchesScreen } from "@/components/churches/churches-screen";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("churches") }; }

/** Verified churches from the Harvest directory, with the ones this person follows. The directory stays closed in production until the open-listing rules are decided. */
export default async function Churches() {
  if (!churchDirectoryListingEnabled()) notFound();
  const session = await pageSession("personal");
  const [list, create, followed] = await Promise.all([listChurches(getDb(), session.user.id), freeCreateOptions(getDb(), session.user.id), followedMinistries(getDb(), session.user.id)]);
  // Followed ministries that are not directory churches: any ministry with a public page can be followed from that page.
  const listed = new Set(list.items.map((item) => item.ministryId)), others = followed.filter((ministry) => !listed.has(ministry.tenantId));
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "discover", page: "churches", signedIn: true, name: session.user.name, returnTo: "/account/churches", create };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="home" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 lg:!pb-0 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <ChurchesScreen others={others} switcher={ministerDirectoryEnabled() ? <DirectorySwitch current="churches" /> : null} initial={list.items.map((church) => ({
      ministryId: church.ministryId, name: church.name, following: church.following,
      denomination: typeof church.fields.tradition === "string" ? church.fields.tradition : "",
      places: church.locations.flatMap((location) => [location.city, location.region ?? ""]),
    }))} />
  </DiscoverFrame>;
}
