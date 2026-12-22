import "server-only";
import { getFormatter, getTranslations } from "next-intl/server";
import type { Database } from "../../db/client";
import type { DiscoverExtraRow } from "../../components/discover/discover-phone";
import { personalEventList } from "../personal-events";

/**
 * The phone Discover's Events section: the upcoming events of the communities this person joined (`null` when they could not be read, so the screen can say so). Churches, serving
 * and ministers are not part of Discover (founder, 22 Dec 2026), so nothing of them is read or sent here. Events across every ministry wait for the public
 * event discovery (migration 0281): replace this read when it lands.
 */
export async function discoverEventRows(db: Database, user: string, now: number): Promise<DiscoverExtraRow[] | null> {
  const format = await getFormatter(), t = await getTranslations("DiscoverScreens.phone");
  const events = await personalEventList(db, user, "upcoming", now).catch(() => null);
  return events?.map(({ slug, event }) => {
    const at = new Date(event.startsAt), timeZone = event.timeZone;
    return { id: event.id, title: event.title, href: `/communities/${encodeURIComponent(slug)}/events/${event.id}`,
      subtitle: t("when", { day: format.dateTime(at, { weekday: "short", day: "numeric", month: "short", timeZone }), time: format.dateTime(at, { hour: "numeric", minute: "2-digit", timeZone }) }) };
  }) ?? null;
}
