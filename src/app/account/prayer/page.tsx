import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listPrayers } from "@/server/personal-prayers";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { PrayerScreen } from "@/components/prayer/prayer-screen";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("prayer") }; }

/** The signed-in person's private prayer list. Only they can read or write it (row-level security by user); nobody else, including a ministry's owners, sees it. */
export default async function MyPrayers({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), { open } = await searchParams;
  const [prayers, create] = await Promise.all([listPrayers(getDb(), session.user.id), freeCreateOptions(getDb(), session.user.id)]);
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "prayer", signedIn: true, name: session.user.name, returnTo: "/account/prayer", create, title: (await getTranslations("ComponentsAppShell"))("phoneApps.prayer") };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const rows = prayers.map((prayer) => ({ ...prayer, answeredAt: prayer.answeredAt ? new Date(prayer.answeredAt).toISOString() : null, createdAt: new Date(prayer.createdAt).toISOString() }));
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    {/* The + sheet adds a prayer and refreshes the page: a new id list remounts the screen with it. */}
    <PrayerScreen key={rows.map((row) => row.id).join()} initial={rows} open={typeof open === "string" ? open : undefined} />
  </DiscoverFrame>;
}
