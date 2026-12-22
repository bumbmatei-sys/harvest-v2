import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { listOpenShifts, listPersonalServing } from "@/server/personal-serving";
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
export default async function MyServing({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const session = await pageSession("personal"), db = getDb(), { open: asked } = await searchParams;
  const [shifts, open, create] = await Promise.all([listPersonalServing(db, session.user.id), listOpenShifts(db, session.user.id), freeCreateOptions(db, session.user.id)]);
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "serving", signedIn: true, name: session.user.name, returnTo: "/account/serving", create, title: (await getTranslations("MyServing"))("title") };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const iso = <T extends { startsAt: Date; endsAt: Date }>(shift: T) => ({ ...shift, startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString() });
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <ServingScreen shifts={shifts.map(iso)} open={open.map(iso)} show={typeof asked === "string" ? asked : undefined} />
  </DiscoverFrame>;
}
