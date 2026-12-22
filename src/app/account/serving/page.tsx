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
import { MyServing as Invitations } from "@/components/serving/my-serving";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** The signed-in person's own volunteer shifts across their ministries, read from the ministries' rosters (no personal serving data of its own). */
export default async function MyServing() {
  // Closed in production with the other personal tools until they are switched on.
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), db = getDb();
  const [shifts, create] = await Promise.all([listPersonalServing(db, session.user.id), freeCreateOptions(db, session.user.id)]);
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "serving", signedIn: true, name: session.user.name, returnTo: "/account/serving", create, title: (await getTranslations("MyServing"))("title") };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const rows = shifts.map((shift) => ({ ...shift, startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString() }));
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    {/* An invitation mail lands here: what waits for an answer comes first, then, for a ministry the person is not a member of, their own serving there. */}
    <div className="mb-4 empty:hidden"><Invitations invitationsOnly withOutside /></div>
    <ServingScreen shifts={rows} />
  </DiscoverFrame>;
}
