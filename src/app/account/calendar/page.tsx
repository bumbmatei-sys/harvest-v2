import { PageTitle } from "@/components/shell/page-chips";
import { communitiesEnabled } from "@/server/communities-mode";
import { clockLocale } from "@/server/clock-locale";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { eventsEnabled } from "@/server/events-mode";
import { PersonalCalendar } from "@/components/calendar/personal-calendar";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("calendar") }; }

/** The signed-in person's own calendar: the events they are going to and their private reminders (only they can read or write the reminders; row-level security by user). */
export default async function MyCalendar({ searchParams }: { searchParams: Promise<{ open?: string; day?: string; new?: string }> }) {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), { open, day } = await searchParams;
  const create = await freeCreateOptions(getDb(), session.user.id);
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "calendar", signedIn: true, name: session.user.name, returnTo: "/account/calendar", create, title: (await getTranslations("ComponentsAppShell"))("phoneApps.calendar") };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-4"><PageTitle pair="calendar" current="all" only={communitiesEnabled() ? undefined : ["all"]} />
    <PersonalCalendar sync={eventsEnabled()} openReminder={typeof open === "string" ? open : undefined} startDay={typeof day === "string" ? day : undefined} clocks={await clockLocale(session.user.id)} /></div>
  </DiscoverFrame>;
}
