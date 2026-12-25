import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  communities, communityApplications, communityCategories, communityInvites, communityMemberships, discoverControls,
  discoverListings, entitlements,
} from "@/db/schema";
import { createCategory, createCommunity, createInvite } from "@/server/communities";
import { areaCases, managers, readers, type MatrixFixture } from "./cases";

const local = "Synthetic matrix community";
const foreign = "Synthetic other ministry community";
const read = { staff: readers, grants: ["communities", "view", "manage"], denied: 403 } as const;
const manage = { staff: managers, grants: ["communities", "manage"], denied: 403 } as const;
const root = "/[communityId]";
const communityTables = [communities, discoverControls, discoverListings] as const;
const applicationTables = [communityApplications, communityMemberships, entitlements] as const;
const slug = () => `matrix-${randomUUID()}`;
const address = () => `${randomUUID()}@example.invalid`;

export async function seedCommunities({ admin, db, people }: MatrixFixture) {
  async function seed(tenant: string, user: string, title: string) {
    const community = await createCommunity(db, user, tenant, { name: title, slug: slug() });
    const category = await createCategory(db, user, tenant, community.id, { name: `${title} topic` });
    const invite = await createInvite(db, user, tenant, community.id, { email: address() });
    const { rows: [application] } = await admin.query(
      "INSERT INTO community_applications (tenant_id, community_id, user_id, questions_version, rules_version, adult_confirmed_at) VALUES ($1, $2, $3, 1, 1, now()) RETURNING id",
      [tenant, community.id, people.member],
    );
    return { community, category, invite, application: String(application.id) };
  }
  return {
    own: await seed(people.tenant, people.owner, local),
    other: await seed(people.other, people.outsider, foreign),
  };
}

type Records = Awaited<ReturnType<typeof seedCommunities>>;
const own = (_: MatrixFixture, { own, other }: Records) => ({
  params: { communityId: own.community.id },
  excluded: [foreign, other.community.id, other.category.id, other.invite.id, other.application],
});
const otherCommunity = (records: Records) => ({ foreign: { communityId: records.other.community.id }, missing: { communityId: randomUUID() } });
const showsLocal = (text: string) => expect(text).toContain(local);

function category(body?: unknown) {
  return async ({ db, people }: MatrixFixture, records: Records) => {
    const row = await createCategory(db, people.owner, people.tenant, records.own.community.id, { name: `Synthetic topic ${randomUUID().slice(0, 8)}` });
    return { params: { communityId: records.own.community.id, categoryId: row.id }, body };
  };
}

export const communityCases = areaCases<Records>("/communities", [
  { path: root, method: "GET", ...read, prepare: own, foreign: otherCommunity, verify: showsLocal },
  {
    path: root, method: "PATCH", ...manage, tables: communityTables,
    prepare: async ({ db, people }) => {
      const row = await createCommunity(db, people.owner, people.tenant, { name: local, slug: slug() });
      return { params: { communityId: row.id }, body: { version: row.version, name: "Synthetic renamed community" } };
    },
  },
  {
    path: root + "/publish", method: "POST", ...manage, tables: communityTables,
    prepare: async ({ admin, db, people }) => {
      const row = await createCommunity(db, people.owner, people.tenant, { name: local, slug: slug() });
      await admin.query("UPDATE communities SET status = 'published' WHERE id = $1", [row.id]);
      return { params: { communityId: row.id }, body: { version: row.version, published: false } };
    },
  },
  {
    path: root + "/archive", method: "POST", staff: ["owner"], denied: 403, tables: communityTables,
    prepare: async ({ admin, db, people }) => {
      const row = await createCommunity(db, people.owner, people.tenant, { name: local, slug: slug() });
      await admin.query("UPDATE communities SET status = 'published' WHERE id = $1", [row.id]);
      return { params: { communityId: row.id }, body: { archived: true } };
    },
  },
  { path: root + "/categories", method: "GET", ...read, prepare: own, foreign: otherCommunity, verify: showsLocal },
  {
    path: root + "/categories", method: "POST", ...manage, tables: [communityCategories],
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { name: "Synthetic new topic" } }),
  },
  {
    path: root + "/categories/[categoryId]", method: "PATCH", ...manage, tables: [communityCategories],
    prepare: category({ name: "Synthetic updated topic", hostsOnly: true }),
  },
  {
    path: root + "/categories/[categoryId]", method: "DELETE", ...manage, tables: [communityCategories],
    prepare: category(),
  },
  {
    path: root + "/invites", method: "GET", ...manage, prepare: own, foreign: otherCommunity,
    verify: (text, records) => expect(text).toContain(records.own.invite.id),
  },
  {
    path: root + "/invites", method: "POST", ...manage, status: 201, tables: [communityInvites],
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { email: address() } }),
  },
  {
    path: root + "/invites/[inviteId]", method: "DELETE", ...manage, status: 204, tables: [communityInvites],
    prepare: async (fixture, records) => {
      const { db, people } = fixture;
      const invite = await createInvite(db, people.owner, people.tenant, records.own.community.id, { email: address() });
      return { ...own(fixture, records), params: { communityId: records.own.community.id, inviteId: invite.id }, body: {} };
    },
  },
  {
    path: root + "/applications", method: "GET", ...manage, prepare: own, foreign: otherCommunity,
    verify: (text, records) => expect(text).toContain(records.own.application),
  },
  {
    path: root + "/applications/[applicationId]", method: "PATCH", ...manage, tables: applicationTables,
    prepare: (fixture, records, actor) => ({
      ...own(fixture, records), params: { communityId: records.own.community.id, applicationId: records.own.application },
      body: { action: "note", note: `Synthetic reviewer note ${actor.label}` },
    }),
  },
  { path: root + "/stats", method: "GET", ...manage, prepare: own, foreign: otherCommunity },
]);
