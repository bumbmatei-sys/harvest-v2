import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listPersonalServing } from "@/server/personal-serving";
import { teamTrips } from "@/server/blog-team";
import { TripAlbumRows } from "@/components/blog/trip-album-rows";
import { servingMine } from "@/server/serving";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { ServingScreen } from "@/components/serving/serving-screen";
import { MyServing as Invitations } from "@/components/serving/my-serving";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("serving") }; }

/** The signed-in person's own volunteer shifts across their ministries, read from the ministries' rosters (no personal serving data of its own). */
export default async function MyServing() {
  // Closed in production with the other personal tools until they are switched on.
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), db = getDb();
  const [shifts, create, own] = await Promise.all([listPersonalServing(db, session.user.id), freeCreateOptions(db, session.user.id), servingMine(db, session.user.id)]);
  const trips = await teamTrips(db, session.user.id);
  // What a shared service adds to a shift: its order, and the person's own answer.
  const answers = new Map(own.ministries.flatMap((ministry) => ministry.shifts.map((shift) => [shift.slotId, shift] as const)));
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "serving", signedIn: true, name: session.user.name, returnTo: "/account/serving", create, title: (await getTranslations("MyServing"))("title") };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const rows = shifts.map((shift) => { const answer = answers.get(shift.slotId); return { ...shift, startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString(), cancelledAt: shift.cancelledAt?.toISOString() ?? null,
    serviceId: answer?.serviceId ?? null, confirmed: answer?.confirmed ?? false, timeChanged: answer?.timeChanged ?? false, newDate: answer?.newDate ?? false, leads: answer?.leads ?? false }; });
  return <DiscoverFrame signedIn tab="serving" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-4 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    {/* An invitation mail lands here: what waits for an answer comes first, then, for a ministry the person is not a member of, their own serving there. */}
    <ServingScreen shifts={rows} intro={<><div className="empty:hidden"><Invitations invitationsOnly withOutside /></div>{trips.length > 0 && <TripAlbumRows trips={trips} />}</>} />
  </DiscoverFrame>;
}
