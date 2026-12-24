import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { pageSession } from "@/server/page-session";
import { eventFeed } from "@/server/event-notices";
import { listPersonalNotices } from "@/server/personal-notices";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { duePlanReminders } from "@/server/reading-plans";
import { AccountScreen } from "@/components/account/account-screen";
import { MinistryQuestions } from "@/components/account/ministry-questions";
import { NotificationsScreen } from "@/components/account/notifications-screen";
import { myMinistryQuestions } from "@/server/follow-up-offers";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Most notices listed at once (each community's bell list holds up to 30). */
const shownNotices = 60;

/** Notifications (FA-4): the person's community notices across their joined communities, read through each community's existing bell list. */
export default async function Notifications() {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("AccountScreens");
  const [questions, items, events, reminders] = await Promise.all([myMinistryQuestions(getDb(), session.user.id), listPersonalNotices(getDb(), session.user.id, shownNotices), eventFeed(getDb(), session.user.id),
    bibleScreensEnabled() ? duePlanReminders(getDb(), session.user.id) : []]);
  return <AccountScreen slot="notifications" title={t("notifications.title")} backHref="/account/welcome">
    <div className="space-y-3"><MinistryQuestions initial={questions} />
    <NotificationsScreen initial={items} initialEvents={events} reminders={reminders} waiting={questions.length > 0} /></div>
  </AccountScreen>;
}
