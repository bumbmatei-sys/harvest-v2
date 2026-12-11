import { randomUUID } from "node:crypto";
import { auditLogs } from "@/db/schema";
import { createCommunity } from "@/server/communities";
import type { MatrixCase, MatrixFixture } from "./cases";

export const seedCommunityLive = async ({ db, people }: MatrixFixture) =>
  ({ slug: String((await createCommunity(db, people.owner, people.tenant, { name: "Synthetic live", slug: `matrix-${randomUUID()}` })).slug) });
type Records = Awaited<ReturnType<typeof seedCommunityLive>>;
const prepare = (_: MatrixFixture, records: Records) => ({
  params: { slug: records.slug, eventId: randomUUID(), commentId: randomUUID(), requestId: randomUUID() }, body: {},
});
/** Live comments, prayer and the control room are switched off before the session is read: every caller receives 404 and nothing changes. */
export const communityLiveCases = ([
  ["/live/[eventId]/comments", "GET"], ["/live/[eventId]/comments", "POST"], ["/live/[eventId]/comments/moderation", "GET"],
  ["/live/[eventId]/comments/[commentId]/moderation", "POST"], ["/live/[eventId]/comments/[commentId]/report", "POST"],
  ["/live/[eventId]/prayer", "GET"], ["/live/[eventId]/prayer", "POST"], ["/live/[eventId]/prayer/review", "GET"],
  ["/live/[eventId]/prayer/review/[requestId]", "PATCH"], ["/live/control-room", "GET"], ["/live/control-room/[eventId]", "GET"],
  ["/live/control-room/[eventId]", "POST"],
] as const).map(([path, method]) => ({
  path: `/api/communities/[slug]${path}`, method, staff: [], denied: 404, signedOut: 404, status: 404,
  prepare: (fixture: MatrixFixture, records: Records) => ({ ...prepare(fixture, records), body: method === "GET" ? undefined : {} }), tables: [auditLogs],
})) as MatrixCase<Records>[];
