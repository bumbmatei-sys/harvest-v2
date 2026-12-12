import { communityCalendarState, resetCommunityCalendar, revokeCommunityCalendar } from "@/server/community-calendar-feed";
import { eventsRoute } from "@/server/events";

export const runtime = "nodejs";
export const GET = eventsRoute(({ db, user }) => communityCalendarState(db, user), { write: false });
export const POST = eventsRoute(({ db, user }) => resetCommunityCalendar(db, user), { write: true, maxJsonBytes: 1024 });
export const DELETE = eventsRoute(({ db, user }) => revokeCommunityCalendar(db, user), { write: true, maxJsonBytes: 1024 });
