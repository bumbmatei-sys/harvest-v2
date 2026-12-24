import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { communityEventLinks, eventFiles, eventJoinLinks, eventPublicPages, eventRsvps, eventSeries, events, linkedDrafts, newsletterCampaigns, outboxEvents } from "@/db/schema";
import { createCommunity } from "@/server/communities";
import { confirmEventCoverUpload, createEventCoverUpload, setEventCover } from "@/server/event-covers";
import { setEventPublicPage } from "@/server/public-events";
import { createLinkedDraft, draftsFrom } from "@/server/linked-drafts";
import { sourceChange } from "@/server/linked-draft-changes";
import { repeatEvent, rsvpEvent, saveEvent, setEventPlacement, transitionEvent } from "@/server/events";
import { areaCases, managers, type MatrixFixture } from "./cases";
import { coverIntent, eventStorage } from "./event-storage";

const local = "Synthetic matrix event";
const foreign = "Synthetic other ministry event";
const joinUrl = "https://event.example.invalid/synthetic-matrix";
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const input = (title: string) => ({ version: 0, title, timeZone: "UTC", startsAt: at(15), endsAt: at(90), joinUrl });
const manage = { staff: managers, grants: ["communities", "manage"], denied: 404 } as const;
const event = "/[eventId]";
const stateTables = [events, eventFiles, eventJoinLinks, eventRsvps, communityEventLinks, outboxEvents, eventPublicPages] as const;
const seriesTables = [events, eventSeries, eventJoinLinks, communityEventLinks, outboxEvents, eventPublicPages] as const;
const coverTables = [events, eventFiles, outboxEvents] as const;

export async function makeDraftEvent(fixture: MatrixFixture, title: string, other = false) {
  const { db, people } = fixture;
  const tenant = other ? people.other : people.tenant;
  const owner = other ? people.outsider : people.owner;
  const eventId = randomUUID();
  await saveEvent(db, owner, tenant, eventId, input(title));
  return { eventId, tenant, owner };
}

const later = () => new Date(Date.now() + 22 * 86_400_000).toISOString().slice(0, 10);
async function makeSeries(fixture: MatrixFixture) {
  const row = await makeDraftEvent(fixture, local);
  await repeatEvent(fixture.db, row.owner, row.tenant, row.eventId, { version: 1, frequency: "weekly", until: later() });
  return row.eventId;
}

async function addCover(fixture: MatrixFixture, event: Awaited<ReturnType<typeof makeDraftEvent>>) {
  const scope = { tenantId: event.tenant, eventId: event.eventId };
  const upload = await createEventCoverUpload(fixture.db, event.owner, scope, coverIntent, eventStorage);
  await confirmEventCoverUpload(fixture.db, event.owner, scope, upload.file.id, eventStorage);
  await setEventCover(fixture.db, event.owner, scope, { fileId: upload.file.id, version: 1 });
  return upload.file.id;
}

export async function seedEvents(fixture: MatrixFixture) {
  const { admin, db, people } = fixture;
  const own = await makeDraftEvent(fixture, local);
  const other = await makeDraftEvent(fixture, foreign, true);
  const { id: communityId } = await createCommunity(db, people.owner, people.tenant, {
    name: "Synthetic Events community", slug: "matrix-events",
  });
  // Keep the ministry role separate from attendance. A ministry viewer can be an enrolled attendee.
  await admin.query("UPDATE communities SET status = 'published' WHERE id = $1", [communityId]);
  for (const user of [people.member, people.viewer]) {
    await admin.query("INSERT INTO community_memberships(tenant_id, community_id, user_id, status) VALUES ($1, $2, $3, 'active')",
      [people.tenant, communityId, user]);
    await admin.query("INSERT INTO entitlements(tenant_id, user_id, resource_type, resource_id, source) VALUES ($1, $2, 'community', $3, 'admin_grant')",
      [people.tenant, user, communityId]);
  }
  await setEventPlacement(db, own.owner, own.tenant, own.eventId, communityId, true);
  const ownCover = await addCover(fixture, own);
  const otherCover = await addCover(fixture, other);
  await transitionEvent(db, own.owner, own.tenant, own.eventId, { action: "publish", version: 2 });
  await transitionEvent(db, other.owner, other.tenant, other.eventId, { action: "publish", version: 2 });
  // The event is also listed on the public page: the generic routes must stay closed to a visitor who is not admitted (visitors RSVP only through the public path).
  await setEventPublicPage(db, own.owner, own.tenant, own.eventId, { listed: true, online: false, showLocation: false });
  await rsvpEvent(db, people.member, people.tenant, own.eventId, { state: "going", expectedVersion: 0 });
  return { own: own.eventId, other: other.eventId, ownCover, otherCover, communityId, member: people.member };
}

type Records = Awaited<ReturnType<typeof seedEvents>>;
const own = (_: MatrixFixture, records: Records) => ({
  params: { eventId: records.own }, excluded: [records.other, records.otherCover, foreign],
});
const otherEvent = (records: Records) => ({ foreign: { eventId: records.other }, missing: { eventId: randomUUID() } });
const managerOrAttendee = (label: string, area?: string, level?: string) =>
  ["owner", "admin", "member", "viewer"].includes(label) || (area === "communities" && level === "manage");
const showsEvent = (text: string) => expect(text).toContain(local);

export const eventCases = [...areaCases<Records>("/events", [
  {
    path: "", method: "GET", ...manage, staff: [], grants: ["communities"], allSignedIn: true,
    prepare: (fixture, records) => ({
      ...own(fixture, records), query: new URLSearchParams({ from: at(-5), to: at(120) }),
    }),
    verify: (text, records, actor) => {
      if (managerOrAttendee(actor.label, actor.area, actor.level)) expect(text).toContain(records.own);
      else expect(JSON.parse(text)).toEqual([]);
    },
  },
  {
    path: event, method: "GET", ...manage, staff: ["owner", "admin", "member", "viewer"],
    prepare: own, foreign: otherEvent, verify: showsEvent,
  },
  {
    path: event, method: "PUT", ...manage, tables: stateTables,
    prepare: () => ({ params: { eventId: randomUUID() }, body: input(local) }),
  },
  {
    path: event, method: "PATCH", ...manage, tables: stateTables,
    prepare: async (fixture) => ({
      params: { eventId: (await makeDraftEvent(fixture, local)).eventId }, body: { action: "publish", version: 1 },
    }),
  },
  {
    path: event + "/calendar", method: "GET", ...manage, staff: ["owner", "admin", "member", "viewer"],
    prepare: own, foreign: otherEvent, verify: showsEvent,
  },
  {
    path: event + "/roster", method: "GET", ...manage, prepare: own, foreign: otherEvent,
    verify: (text, records) => expect(text).toContain(records.member),
  },
  {
    path: event + "/join", method: "POST", ...manage, tables: stateTables, scenario: "staff preview",
    prepare: (fixture, records) => ({ ...own(fixture, records), query: new URLSearchParams({ preview: "1" }), body: {} }),
    verify: (text) => expect(JSON.parse(text)).toEqual({ url: joinUrl }),
  },
  {
    path: event + "/rsvp", method: "PUT", ...manage, staff: ["owner", "member", "viewer"], grants: ["communities"], tables: stateTables,
    prepare: (fixture, records, actor) => ({
      ...own(fixture, records), body: { state: "maybe", expectedVersion: actor.label === "member" ? 1 : 0 },
    }),
  },
  {
    path: event + "/public-page", method: "GET", ...manage, prepare: own, foreign: otherEvent,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ listed: true, online: false, showLocation: false }),
  },
  {
    path: event + "/public-page", method: "PUT", ...manage, tables: stateTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { listed: false, online: false, showLocation: false } }),
  },
  {
    path: event + "/series", method: "GET", ...manage, prepare: own, foreign: otherEvent, verify: (text) => expect(JSON.parse(text)).toEqual({ series: null }),
  },
  {
    path: event + "/series", method: "POST", ...manage, tables: seriesTables,
    prepare: async (fixture) => ({
      params: { eventId: (await makeDraftEvent(fixture, local)).eventId }, body: { version: 1, frequency: "weekly", until: later() },
    }),
  },
  {
    path: event + "/series", method: "PUT", ...manage, tables: seriesTables,
    prepare: async (fixture) => {
      const eventId = await makeSeries(fixture), { version, ...fields } = input(local);
      return { params: { eventId }, body: { ...fields, version: version + 2, scope: "all" } };
    },
  },
  {
    path: event + "/series", method: "PATCH", ...manage, tables: seriesTables,
    prepare: async (fixture) => ({ params: { eventId: await makeSeries(fixture) }, body: { action: "publish", version: 2 } }),
  },
  {
    path: event + "/cover", method: "GET", ...manage, staff: ["owner", "admin", "member", "viewer"],
    prepare: own, foreign: otherEvent, verify: (text, records) => expect(text).toContain(records.ownCover),
  },
  {
    path: event + "/cover", method: "PUT", ...manage, tables: coverTables,
    prepare: async (fixture) => {
      const row = await makeDraftEvent(fixture, local);
      await addCover(fixture, row);
      return { params: { eventId: row.eventId }, body: { fileId: null, version: 2 } };
    },
  },
  {
    path: event + "/cover/uploads", method: "POST", ...manage, tables: coverTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: coverIntent }),
  },
  {
    path: event + "/cover/uploads/[fileId]/confirm", method: "POST", ...manage, tables: coverTables,
    prepare: async (fixture, _, actor) => {
      const { db, people } = fixture;
      const row = await makeDraftEvent(fixture, local);
      const uploader = managerOrAttendee(actor.label, actor.area, actor.level) && actor.label !== "member" && actor.label !== "viewer"
        ? actor.user! : people.owner;
      const { file } = await createEventCoverUpload(db, uploader, { tenantId: people.tenant, eventId: row.eventId }, coverIntent, eventStorage);
      return { params: { eventId: row.eventId, fileId: file.id }, body: {} };
    },
  },
  {
    path: event + "/communities/[communityId]", method: "PUT", ...manage, tables: stateTables,
    prepare: async (fixture, records) => ({
      params: { eventId: (await makeDraftEvent(fixture, local)).eventId, communityId: records.communityId }, body: {},
    }),
  },
  {
    path: event + "/communities/[communityId]", method: "DELETE", ...manage, tables: stateTables,
    prepare: async (fixture, records) => {
      const row = await makeDraftEvent(fixture, local);
      await setEventPlacement(fixture.db, row.owner, row.tenant, row.eventId, records.communityId, true);
      return { params: { eventId: row.eventId, communityId: records.communityId }, body: {} };
    },
  },
]),
// A draft made from a record: only someone who can read the source and make something from it.
...areaCases<Records>("/linked-drafts", [
  {
    path: "", method: "GET", staff: managers, denied: 404,
    prepare: async (fixture) => ({ query: new URLSearchParams({ source: "event", sourceId: (await makeDraftEvent(fixture, local)).eventId }) }),
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ drafts: [] }),
  },
  {
    path: "", method: "POST", staff: managers, denied: 404, tables: [linkedDrafts, newsletterCampaigns, events],
    prepare: async (fixture) => ({ body: { source: "event", sourceId: (await makeDraftEvent(fixture, local)).eventId, target: "newsletter", requestId: randomUUID() } }),
  },
  {
    path: "", method: "PATCH", staff: managers, denied: 404, tables: [linkedDrafts, newsletterCampaigns, events],
    prepare: async (fixture) => {
      const { db } = fixture, { eventId, tenant, owner } = await makeDraftEvent(fixture, local);
      await createLinkedDraft(db, owner, tenant, { source: "event", sourceId: eventId, target: "newsletter", requestId: randomUUID() });
      await saveEvent(db, owner, tenant, eventId, { ...input("Synthetic changed event"), version: 1 });
      const [link] = (await draftsFrom(db, owner, tenant, { source: "event", sourceId: eventId })).drafts;
      return { body: { action: "keep", linkId: link.id, seen: (await sourceChange(db, owner, tenant, { linkId: link.id })).seen } };
    },
  },
])];
