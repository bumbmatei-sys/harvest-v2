import "server-only";
import { getFormatter, getTranslations } from "next-intl/server";
import type { Database } from "../../db/client";
import type { DiscoverExtras } from "../../components/discover/discover-phone";
import { churchDirectoryListingEnabled, searchChurchDirectory } from "../church-directory";
import { personalEventList } from "../personal-events";
import { listOpenShifts } from "../personal-serving";

/**
 * The phone Discover's sections outside the listings, each from a read that exists: the verified church directory (public), the person's open shifts and the
 * upcoming events of the communities they joined. A section whose module is off, or that needs a person when there is none, is left out; a failed read
 * leaves it out too. Events across every ministry wait for the public event discovery (migration 0281): replace the events read here when it lands.
 */
export async function discoverPhoneSections(db: Database, user: string | null, now: number): Promise<DiscoverExtras> {
  const format = await getFormatter(), t = await getTranslations("DiscoverScreens.phone");
  const when = (at: Date, timeZone: string) => t("when", { day: format.dateTime(at, { weekday: "short", day: "numeric", month: "short", timeZone }), time: format.dateTime(at, { hour: "numeric", minute: "2-digit", timeZone }) });
  const [churches, shifts, events] = await Promise.all([
    churchDirectoryListingEnabled() ? searchChurchDirectory(db, { name: null, cityRegion: null, after: null }).then((page) => page.items).catch(() => undefined) : undefined,
    user ? listOpenShifts(db, user).catch(() => undefined) : undefined,
    user ? personalEventList(db, user, "upcoming", now).catch(() => undefined) : undefined,
  ]);
  return {
    ...(churches ? { churches: churches.map((church) => ({ id: church.ministryId, title: church.name, subtitle: [church.locations[0]?.city, church.locations[0]?.serviceTimes[0]].filter(Boolean).join(" · "),
      href: user ? `/account/churches?open=${church.ministryId}` : `/sign-in?next=${encodeURIComponent("/account/churches")}` })) } : {}),
    ...(shifts ? { serving: shifts.map((shift) => ({ id: shift.slotId, title: shift.roleName, subtitle: t("meta", { ministry: shift.ministryName, when: when(shift.startsAt, shift.timeZone) }), href: `/account/serving?open=${shift.slotId}` })) } : {}),
    ...(events ? { events: events.map(({ slug, event }) => ({ id: event.id, title: event.title, subtitle: when(new Date(event.startsAt), event.timeZone), href: `/communities/${encodeURIComponent(slug)}/events/${event.id}` })) } : {}),
  };
}
