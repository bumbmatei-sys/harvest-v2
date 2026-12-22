import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listPersonalServing } from "@/server/personal-serving";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { ServingScreen } from "@/components/serving/serving-screen";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** The signed-in person's own volunteer shifts across their ministries, read from the ministries' rosters (no personal serving data of its own). */
export default async function MyServing() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), db = getDb();
  const [shifts, create] = await Promise.all([listPersonalServing(db, session.user.id), freeCreateOptions(db, session.user.id)]);
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "serving", signedIn: true, name: session.user.name, returnTo: "/account/serving", create, title: (await getTranslations("MyServing"))("title") };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const iso = <T extends { startsAt: Date; endsAt: Date }>(shift: T) => ({ ...shift, startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString() });
  return <DiscoverFrame signedIn tab="serving" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-4 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    {/* Invitations go here, above the list: `<MyServing invitationsOnly />` (@/components/serving/my-serving, with the invite server work). */}
    <ServingScreen shifts={shifts.map(iso)} />
  </DiscoverFrame>;
}
