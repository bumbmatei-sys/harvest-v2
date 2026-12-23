import { z } from "zod";
import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { AccessError } from "@/server/permissions";
import { readBoundedJson } from "@/server/request-json";
import { communitiesEnabled } from "@/server/communities-mode";
import { eventFeed, readEventNotices } from "@/server/event-notices";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { personalNoticeSummary } from "@/server/personal-notices";

/** Most notices listed at once, as on the Notifications page (each community's bell list holds up to 30). */
const shownNotices = 60;

/** The signed-in person's notices across their joined communities, read when the header bell opens its sheet. Never cached. */
export const runtime = "nodejs";
const readInput = z.strictObject({ ids: z.union([z.literal("all"), z.array(z.uuid()).min(1).max(100)]) });

export async function GET(request: Request) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    const [summary, events] = await Promise.all([personalNoticeSummary(getDb(), user, shownNotices), eventFeed(getDb(), user)]);
    return Response.json({ ...summary, events, unread: summary.unread + events.filter((item) => item.unread).length }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

/** Marks the person's event notices read: the listed ids, or all. Community notices keep their own routes. */
export async function POST(request: Request) {
  if (!communitiesEnabled()) return new Response(null, { status: 404 });
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    const { ids } = readInput.parse(await readBoundedJson(request, 8192, () => new AccessError(413, message("Errors.checkTheSuppliedDetails"))));
    await readEventNotices(getDb(), user, ids);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
