import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { socialCalendarFeeds, socialDrafts, socialPosts, socialSchedules } from "@/db/schema";
import { socialPlatforms } from "@/lib/social/platforms";
import { socialRouteDeps } from "@/server/social-publish-gate";
import { saveDraft } from "@/server/social/drafts";
import { createPostingSchedule } from "@/server/social/posting-schedules";
import { areaCases, managers, readers, type MatrixFixture } from "./cases";

const ownLabel = "Synthetic matrix social record";
const foreignLabel = "Synthetic foreign social record";
const draft = "/drafts/[draftId]";
const schedule = "/schedules/[scheduleId]";
const publish = { staff: managers, grants: ["social", "manage"], denied: 404 } as const;
const ministry = { staff: readers, allMembers: true, grants: ["social", "view", "manage"], denied: 404 } as const;
const document = (content = ownLabel) => ({ type: "post", content, connectionIds: [] });
const scheduleFields = { name: ownLabel, timezone: "UTC", slots: [{ day: 1, time: "09:00" }] };
const draftTables = [socialDrafts, socialPosts] as const;
const withinHour = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

export async function seedSocial({ db, people }: MatrixFixture) {
  const deps = socialRouteDeps();
  const seed = async (owner: string, tenant: string, label: string) => ({
    draft: (await saveDraft(db, owner, tenant, document(label), deps)).draft.id,
    schedule: (await createPostingSchedule(db, owner, tenant, { ...scheduleFields, name: label }, deps)).schedule.id,
  });
  const own = await seed(people.owner, people.tenant, ownLabel);
  const other = await seed(people.outsider, people.other, foreignLabel);
  return { own, other, scheduleVersion: 1 };
}
type Records = Awaited<ReturnType<typeof seedSocial>>;
const record = (_: MatrixFixture, { own, other }: Records) => ({
  params: { draftId: own.draft, scheduleId: own.schedule },
  excluded: [other.draft, other.schedule, foreignLabel],
});
const foreignDraft = ({ other }: Records) => ({ foreign: { draftId: other.draft }, missing: { draftId: randomUUID() } });
const foreignSchedule = ({ other }: Records) => ({ foreign: { scheduleId: other.schedule }, missing: { scheduleId: randomUUID() } });
const includesOwn = (text: string) => expect(text).toContain(ownLabel);

export const socialCases = areaCases<Records>("/social", [
  { path: draft, method: "GET", ...publish, prepare: record, foreign: foreignDraft, verify: includesOwn },
  { path: `${draft}/files`, method: "GET", ...publish, prepare: record, foreign: foreignDraft },
  { path: draft, method: "PATCH", ...publish, tables: draftTables,
    prepare: (fixture, records) => ({ ...record(fixture, records), body: { action: "duplicate", version: 1 } }),
    verify: (text, records) => {
      includesOwn(text);
      expect(JSON.parse(text).draft.id).not.toBe(records.own.draft);
    } },
  { path: "/drafts/preview", method: "POST", ...publish, tables: draftTables,
    prepare: () => ({ body: document() }),
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ destinations: [] }) },
  { path: "/planner", method: "GET", ...publish,
    prepare: (fixture, records) => ({ ...record(fixture, records), query: new URLSearchParams({ from: withinHour(-1), to: withinHour(1), timezone: "UTC" }) }),
    verify: includesOwn },
  { path: "/publishing-status", method: "GET", ...publish, prepare: record,
    verify: (text, records) => expect(JSON.parse(text).items).toContainEqual(expect.objectContaining({ id: records.own.draft, state: "draft" })) },
  { path: "/schedules", method: "GET", ...publish, prepare: record, verify: includesOwn },
  { path: "/schedules", method: "POST", ...publish, tables: [socialSchedules], status: 201,
    prepare: (fixture, records, actor) => ({ ...record(fixture, records), body: {
      ...scheduleFields, platform: socialPlatforms[fixture.actors.indexOf(actor) % socialPlatforms.length],
    } }),
    verify: includesOwn },
  { path: schedule, method: "PATCH", ...publish, tables: [socialSchedules],
    prepare: (fixture, records) => ({ ...record(fixture, records), body: { ...scheduleFields, version: records.scheduleVersion } }),
    verify: (text, records) => {
      const { schedule } = JSON.parse(text);
      expect(schedule).toMatchObject({ id: records.own.schedule, version: records.scheduleVersion + 1 });
      records.scheduleVersion = schedule.version;
    } },
  { path: schedule, method: "DELETE", ...publish, tables: [socialSchedules],
    prepare: async (fixture, records) => {
      // One schedule per platform: replace the platform's schedule each time.
      const platform = socialPlatforms[0];
      await fixture.admin.query("DELETE FROM social_schedules WHERE tenant_id = $1 AND platform = $2", [fixture.people.tenant, platform]);
      const { schedule: created } = await createPostingSchedule(fixture.db, fixture.people.owner, fixture.people.tenant, { ...scheduleFields, platform }, socialRouteDeps());
      return { ...record(fixture, records), params: { ...record(fixture, records).params, scheduleId: created.id }, body: { version: created.version } };
    } },
  { path: schedule + "/queue", method: "GET", ...publish, prepare: record, foreign: foreignSchedule,
    verify: (text) => expect(JSON.parse(text)).toEqual({ queue: [], nextCursor: null }) },
  { path: "/calendar-feed", method: "POST", ...publish, tables: [socialCalendarFeeds],
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ active: true, url: expect.any(String) }) },
  { path: "/calendar-feed", method: "GET", ...ministry,
    verify: (text, _, actor) => {
      const result = JSON.parse(text);
      expect(result.active).toBe(managers.some((role) => role === actor.label) || actor.level === "manage" && actor.area === "social");
      expect(result).not.toHaveProperty("url");
    } },
  { path: "/calendar-feed", method: "DELETE", ...ministry, tables: [socialCalendarFeeds],
    verify: (text) => expect(JSON.parse(text)).toEqual({ active: false, createdAt: null }) },
]);
