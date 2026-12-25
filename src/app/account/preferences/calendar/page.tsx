import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { communitySlug } from "@/server/communities";
import { communityCalendarState } from "@/server/community-calendar-feed";
import { eventsEnabled } from "@/server/events-mode";
import { pageSession } from "@/server/page-session";
import { AccountScreen } from "@/components/account/account-screen";
import { CalendarSync } from "@/components/account/calendar-sync";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Calendar sync (M20): the account's private calendar address for the events of every community it belongs to. Opened from a community's Events menu
 * (`from`, the community's address, so back returns there). The address is shown only right after it is issued.
 */
export default async function CalendarSyncPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  if (!eventsEnabled()) notFound();
  const session = await pageSession("personal"), from = communitySlug.safeParse((await searchParams).from);
  // Calendar sync is a screen of Settings. Only the community's Events menu still comes here, so that back returns to the community.
  if (!from.success) redirect("/account/profile?settings=calendar");
  const [state, t] = await Promise.all([communityCalendarState(getDb(), session.user.id), getTranslations("AccountScreens")]);
  return <AccountScreen slot="calendar-sync" title={t("preferences.calendarSync")} backHref={`/communities/${from.data}/events`}>
    <CalendarSync active={state.active} />
  </AccountScreen>;
}
