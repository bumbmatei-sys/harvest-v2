import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { accountExportRequests, activityReads, churchFollows, churchListingReports, communityPostSaves, homeChurches, inquiries, inquiryBlocks, ministerProfiles, personalBibleSaved, personalNotes, personalPins, personalPrayers, personalReadingPlans, personalReminders, personalSavedPlans, publicAddresses, eventNotices, userProfiles, users, workspaceMembers, workspaces, notificationMutes, workspaceAuthors, onboardingResume, sessions } from "@/db/schema";
import { email, type Actor } from "./fixture";
import { blankMinisterProfile } from "@/lib/minister-profile";
import { seedMinister } from "./ministers";
import { permit, type MatrixCase } from "./cases";

type Ministries = { tenant: string; other: string };
const account = { staff: [], allSignedIn: true, denied: 404 } as const;
/** An approved plan, written directly: review is covered by reading-plans.test.ts. */
async function publishedPlan(admin: { query: (text: string, values: unknown[]) => Promise<{ rows: { id: string }[] }> }, tenant: string) {
  const plan = JSON.stringify({ title: "Synthetic plan", description: "", days: [{ id: randomUUID(), passages: [{ book: "JHN", chapter: 1 }] }] });
  return (await admin.query("insert into reading_plans (tenant_id, draft, published, status) values ($1,$2,$2,'approved') returning id", [tenant, plan])).rows[0].id;
}
const pin = { itemType: "prayer", itemId: "00000000-0000-4000-8000-000000000067" };
const profile = (actor: Actor) => ({ name: `Synthetic profile ${actor.label}`, locale: null, cityRegion: "Synthetic Region" });
const profileTables = [users, userProfiles] as const;
const workspaceName = (actor: Actor) => `Synthetic role matrix workspace ${actor.label}`;
const ministryOwners = ["owner", "other ministry"];
const ownsMinistry = (actor: Actor) => ministryOwners.includes(actor.label);

export const accountCases: MatrixCase<Ministries>[] = [
  { path: "/api/account/activity", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ activity: [] }) },
  { path: "/api/account/bible/saved", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ saved: [] }) },
  { path: "/api/account/bible/saved", method: "POST", ...account, tables: [personalBibleSaved],
    prepare: () => ({ body: { kind: "bookmark", version: "KJV", range: { book: "JHN", chapter: 1, verse: 1 } } }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ kind: "bookmark", version: "KJV" }) },
  { path: "/api/account/bible/saved", method: "DELETE", ...account, tables: [personalBibleSaved],
    prepare: () => ({ body: { id: "00000000-0000-4000-8000-000000000003" } }),
    verify: text => expect(JSON.parse(text)).toEqual({ id: "00000000-0000-4000-8000-000000000003", removed: true }) },
  { path: "/api/account/bible/saved/upload", method: "POST", ...account, tables: [personalBibleSaved],
    prepare: () => ({ body: { items: [] } }),
    verify: text => expect(JSON.parse(text)).toEqual({ uploaded: 0, refused: [] }) },
  { path: "/api/account/reading-plans", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ plans: [] }) },
  { path: "/api/account/reading-plans", method: "POST", ...account, tables: [personalReadingPlans],
    prepare: async ({ admin, people }) => ({ body: { planId: await publishedPlan(admin, people.tenant) } }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ following: true }) },
  { path: "/api/account/reading-plans/[planId]", method: "PATCH", ...account, tables: [personalReadingPlans],
    prepare: async ({ admin, people }, _, actor) => {
      const planId = await publishedPlan(admin, people.tenant);
      if (actor.user) await admin.query("insert into personal_reading_plans (user_id, plan_id) values ($1,$2)", [actor.user, planId]);
      return { params: { planId }, body: { day: 1, done: true } };
    },
    verify: text => expect(JSON.parse(text)).toMatchObject({ done: [1] }) },
  { path: "/api/account/reading-plans/[planId]", method: "DELETE", ...account, tables: [personalReadingPlans],
    prepare: () => ({ params: { planId: "00000000-0000-4000-8000-000000000004" } }),
    verify: text => expect(JSON.parse(text)).toEqual({ planId: "00000000-0000-4000-8000-000000000004", following: false }) },
  { path: "/api/account/reading-plans/[planId]/saved", method: "PUT", ...account, tables: [personalSavedPlans],
    prepare: async ({ admin, people }) => ({ params: { planId: await publishedPlan(admin, people.tenant) } }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ saved: true }) },
  { path: "/api/account/reading-plans/[planId]/saved", method: "DELETE", ...account, tables: [personalSavedPlans],
    prepare: () => ({ params: { planId: "00000000-0000-4000-8000-000000000004" } }),
    verify: text => expect(JSON.parse(text)).toEqual({ planId: "00000000-0000-4000-8000-000000000004", saved: false }) },
  { path: "/api/account/events", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ events: [] }) },
  // Nobody in the matrix registered for this event, so every signed-in caller gets the same 404; my-events.test.ts covers a registrant's download.
  { path: "/api/account/events/[tenantId]/[eventId]/calendar", method: "GET", ...account, allowedFor: () => false,
    prepare: () => ({ params: { tenantId: "00000000-0000-4000-8000-000000000001", eventId: "00000000-0000-4000-8000-000000000002" } }) },
  // The caller's own join link: nobody in the matrix answered this event, so each gets no link.
  { path: "/api/account/events/[tenantId]/[eventId]/link", method: "GET", ...account,
    prepare: () => ({ params: { tenantId: "00000000-0000-4000-8000-000000000001", eventId: "00000000-0000-4000-8000-000000000002" } }),
    verify: text => expect(JSON.parse(text)).toEqual({ link: null }) },
  { path: "/api/account/serving", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual([]) },
  { path: "/api/account/serving/invitations", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ invitations: [], ministries: [] }) },
  // An invitation that is not the caller's, and a ministry they do not serve in, read as not there.
  { path: "/api/account/serving/invitations", method: "POST", ...account, status: 404, tables: [users],
    prepare: () => ({ body: { id: "00000000-0000-4000-8000-000000000001", action: "decline" } }) },
  { path: "/api/account/serving/invitations", method: "PUT", ...account, status: 404, tables: [users],
    prepare: () => ({ body: { action: "away", ministryId: "00000000-0000-4000-8000-000000000001", date: "2027-12-24" } }) },
  // A service whose team the caller is not on reads as not there.
  { path: "/api/account/serving/services/[serviceId]", method: "GET", ...account, status: 404,
    prepare: () => ({ params: { serviceId: "00000000-0000-4000-8000-000000000002" }, query: new URLSearchParams({ ministry: "00000000-0000-4000-8000-000000000001" }) }) },
  { path: "/api/account/serving/services/[serviceId]/files/[position]", method: "GET", ...account, status: 404,
    prepare: () => ({ params: { serviceId: "00000000-0000-4000-8000-000000000002", position: "0" }, query: new URLSearchParams({ ministry: "00000000-0000-4000-8000-000000000001" }) }) },
  // A ministry's question that is not the caller's reads as not there.
  { path: "/api/account/ministry-questions", method: "POST", ...account, status: 404, tables: [users],
    prepare: () => ({ body: { id: "00000000-0000-4000-8000-000000000001", yes: false } }) },
  { path: "/api/account/correction-requests", method: "GET", ...account,
    verify: text => expect(JSON.parse(text).every((row: object) => Object.keys(row).join() === "name,tenantId" || Object.keys(row).join() === "tenantId,name")).toBe(true) },
  // A ministry the caller does not belong to cannot be asked.
  { path: "/api/account/correction-requests", method: "POST", ...account, status: 404, tables: [users],
    prepare: () => ({ body: { tenantId: "00000000-0000-4000-8000-000000000001", wrong: "Synthetic", shouldBe: "Synthetic", key: randomUUID() } }) },
  { path: "/api/account/calendar", method: "GET", ...account,
    prepare: () => ({ query: new URLSearchParams({ from: "2026-12-01", to: "2026-12-31" }) }),
    verify: text => expect(JSON.parse(text)).toEqual({ reminders: [], prayers: [], events: [] }) },
  { path: "/api/account/places", method: "GET", ...account,
    prepare: () => ({ query: new URLSearchParams({ city: "Exampleton", country: "Testland" }) }),
    verify: text => expect(JSON.parse(text)).toEqual({ place: null }) },
  { path: "/api/account/reminders", method: "POST", ...account, tables: [personalReminders],
    prepare: () => ({ body: { action: "create", title: "Synthetic reminder", dueOn: "2026-12-24" } }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ title: "Synthetic reminder", dueOn: "2026-12-24", dueTime: null, location: null, version: 1 }) },
  { path: "/api/account/notes", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ folders: [], notes: [] }) },
  { path: "/api/account/notes", method: "POST", ...account, tables: [personalNotes],
    prepare: () => ({ body: { action: "note", title: "Synthetic draft" } }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ title: "Synthetic draft", version: 1 }) },
  { path: "/api/account/churches", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ items: [], truncated: false }) },
  { path: "/api/account/churches", method: "POST", ...account, tables: [churchFollows],
    prepare: () => ({ body: { tenantId: "00000000-0000-4000-8000-000000000001", follow: false } }),
    verify: text => expect(JSON.parse(text)).toEqual({ tenantId: "00000000-0000-4000-8000-000000000001", following: false }) },
  { path: "/api/account/following", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ items: [] }) },
  // No ministry has published this address, so there is nothing to follow.
  { path: "/api/account/following", method: "POST", ...account, tables: [churchFollows],
    prepare: () => ({ body: { handle: "synthetic-nobody", follow: null } }), status: 404 },
  { path: "/api/account/saved-posts", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ items: [], next: null }) },
  { path: "/api/account/saved-posts", method: "PUT", ...account, tables: [communityPostSaves],
    prepare: () => ({ body: { community: "synthetic", postId: "00000000-0000-4000-8000-000000000001", saved: false } }),
    verify: text => expect(JSON.parse(text)).toEqual({ saved: false }) },
  { path: "/api/account/activity/feed", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ items: [] }) },
  { path: "/api/account/activity/feed", method: "POST", ...account, tables: [activityReads],
    verify: text => expect(JSON.parse(text)).toMatchObject({ readUntil: expect.any(String) }) },
  // The person's own yes to being shown as an author; it is taken back per ministry, by someone who is in it.
  { path: "/api/account/authors", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual([]) },
  { path: "/api/account/authors", method: "PUT", ...permit("workspace:read", 403), tables: [workspaceAuthors],
    prepare: ({ people }) => ({ body: { tenantId: people.tenant } }),
    verify: text => expect(JSON.parse(text)).toEqual([]) },
  { path: "/api/account/minister-profile", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ profile: null }) },
  { path: "/api/account/minister-profile", method: "PUT", ...account, tables: [ministerProfiles],
    prepare: () => ({ body: blankMinisterProfile("Synthetic minister") }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ profile: { displayName: "Synthetic minister", visibility: "hidden" } }) },
  { path: "/api/account/minister-profile", method: "DELETE", ...account, tables: [ministerProfiles],
    verify: text => expect(JSON.parse(text)).toEqual({ profile: null }) },
  { path: "/api/account/home-church", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ homeChurch: null }) },
  // The fixture's ministry is not a listed church: a team member may choose it, anyone else is told it does not exist.
  { path: "/api/account/home-church", method: "PUT", ...account, tables: [homeChurches],
    prepare: () => ({ body: { tenantId: "00000000-0000-4000-8000-000000000001" } }), status: 404 },
  { path: "/api/account/home-church", method: "DELETE", ...account, tables: [homeChurches],
    verify: text => expect(JSON.parse(text)).toEqual({ homeChurch: null }) },
  { path: "/api/account/churches/[tenantId]", method: "GET", ...account, status: 404,
    prepare: () => ({ params: { tenantId: "00000000-0000-4000-8000-000000000001" } }) },

  { path: "/api/account/ministers", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ items: [], next: null }) },
  { path: "/api/account/ministers/[ministerId]", method: "GET", ...account,
    prepare: async fixture => ({ params: await seedMinister(fixture) }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ displayName: "Synthetic listed minister" }) },
  { path: "/api/account/ministers/[ministerId]/photo", method: "GET", ...account,
    prepare: async fixture => ({ params: await seedMinister(fixture) }),
    verify: text => expect(text).toBe("synthetic") },
  { path: "/api/account/ministers/[ministerId]/report", method: "POST", ...account, tables: [ministerProfiles],
    prepare: async fixture => ({ params: await seedMinister(fixture), body: { reason: "other" } }),
    verify: text => expect(JSON.parse(text)).toEqual({ reported: true }) },
  { path: "/api/account/public-address", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ handle: null, locked: false, webPage: false }) },
  { path: "/api/account/public-address", method: "PUT", ...account, tables: [publicAddresses],
    prepare: async ({ admin }, _, actor) => {
      if (actor.user) await admin.query("insert into minister_profiles (user_id,display_name,adult_confirmed_at) values ($1,'Synthetic minister',now()) on conflict (user_id) do update set adult_confirmed_at=now()", [actor.user]);
      return { body: { handle: `matrix-${randomUUID().slice(0, 8)}` } };
    },
    verify: text => expect(JSON.parse(text)).toMatchObject({ locked: false, webPage: false, handle: expect.stringMatching(/^matrix-/) }) },
  { path: "/api/account/public-address/web-page", method: "PUT", ...account, tables: [publicAddresses],
    prepare: () => ({ body: { on: false } }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ webPage: false }) },
  // Contact and invitations (0287). The matrix ministry is not a listed church, and nobody has an invitation; behaviour is in inquiries.test.ts.
  { path: "/api/account/inquiries", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ received: [], sent: [] }) },
  { path: "/api/account/inquiries/[inquiryId]", method: "POST", ...account, status: 404, tables: [inquiries, inquiryBlocks],
    prepare: () => ({ params: { inquiryId: "00000000-0000-4000-8000-000000000001" }, body: { action: "accept" } }) },
  { path: "/api/account/inquiries/[inquiryId]", method: "DELETE", ...account, status: 404, tables: [inquiries],
    prepare: () => ({ params: { inquiryId: "00000000-0000-4000-8000-000000000001" } }) },
  { path: "/api/account/churches/[tenantId]/inquiry", method: "POST", ...account, status: 404, tables: [inquiries],
    prepare: () => ({ params: { tenantId: "00000000-0000-4000-8000-000000000001" }, body: { purpose: "contact", message: "Hello" } }) },
  // The fixture's ministry is not a listed church, so there is nothing to report.
  { path: "/api/account/churches/[tenantId]/report", method: "POST", ...account, status: 404, tables: [churchListingReports],
    prepare: () => ({ params: { tenantId: "00000000-0000-4000-8000-000000000001" }, body: { kind: "closed" } }) },
  { path: "/api/account/prayers", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ prayers: [] }) },
  { path: "/api/account/prayers", method: "POST", ...account, tables: [personalPrayers],
    prepare: () => ({ body: { action: "create", title: "Synthetic prayer" } }),
    verify: text => expect(JSON.parse(text)).toMatchObject({ title: "Synthetic prayer", version: 1 }) },
  // The person's own devices and blocks: every signed-in actor sees only their own.
  { path: "/api/account/blocked", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ people: [] }) },
  { path: "/api/account/devices", method: "GET", ...account,
    verify: text => expect(JSON.parse(text).devices.filter((device: { current: boolean }) => device.current)).toHaveLength(1) },
  { path: "/api/account/devices", method: "DELETE", ...account, tables: [sessions],
    prepare: async ({ admin }, _, actor) => {
      // A second device for the actor, so there is one to sign out.
      if (actor.user) await admin.query("insert into sessions (id, token, user_id, expires_at) values ($1, $1, $2, now() + interval '1 day')", [randomUUID(), actor.user]);
      return { body: { others: true } };
    },
    verify: text => expect(JSON.parse(text)).toEqual({ ok: true }) },
  { path: "/api/account/pins", method: "GET", ...account,
    verify: text => expect(JSON.parse(text)).toEqual({ pins: [] }) },
  { path: "/api/account/pins", method: "POST", ...account, tables: [personalPins],
    prepare: async ({ admin }, _, actor) => {
      if (actor.user) await admin.query("insert into personal_prayers (user_id,id,title) values ($1,$2,'Synthetic pin')", [actor.user, pin.itemId]);
      return { body: pin };
    },
    verify: text => expect(JSON.parse(text)).toEqual({ ...pin, pinned: true }) },
  { path: "/api/account/pins", method: "DELETE", ...account, tables: [personalPins],
    prepare: () => ({ body: pin }),
    verify: text => expect(JSON.parse(text)).toEqual({ ...pin, pinned: false }) },
  { path: "/api/account/learning", method: "GET", ...account,
    verify: (text) => expect(JSON.parse(text)).toEqual([]) },
  { path: "/api/account/resources", method: "GET", ...account,
    verify: (text) => expect(JSON.parse(text)).toEqual([]) },
  { path: "/api/account/notifications", method: "GET", ...account,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ unread: 0, items: [], events: [] }) },
  { path: "/api/account/notifications", method: "POST", ...account, tables: [eventNotices],
    prepare: () => ({ body: { ids: "all" } }) },
  { path: "/api/account/notifications/kinds", method: "GET", ...account,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ muted: [] }) },
  { path: "/api/account/notifications/kinds", method: "PUT", ...account, tables: [notificationMutes],
    prepare: () => ({ body: { kind: "event_changed", on: false } }) },
  { path: "/api/account/notifications/unread", method: "GET", ...account,
    verify: (text) => expect(JSON.parse(text)).toEqual({ unread: 0 }) },
  { path: "/api/account/home-prefs", method: "GET", ...account,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ collapsedGroups: [] }) },
  { path: "/api/account/home-prefs", method: "PUT", ...account, tables: [userProfiles],
    prepare: () => ({ body: { favorites: ["bible", "notes"] } }),
    verify: (text) => expect(JSON.parse(text)).toEqual({ favorites: ["bible", "notes"], collapsedGroups: [], welcomeClosed: false }) },
  { path: "/api/account/profile", method: "GET", ...account,
    verify: (text, _, actor) => expect(JSON.parse(text)).toMatchObject({ email: email(actor.user!), name: actor.user }) },
  { path: "/api/account/profile", method: "PUT", ...account, tables: profileTables,
    prepare: (_, __, actor) => ({ body: profile(actor) }),
    verify: (text, _, actor) => expect(JSON.parse(text)).toMatchObject({ email: email(actor.user!), ...profile(actor) }) },
  { path: "/api/account/first-steps", method: "GET", ...account,
    verify: (text) => expect(JSON.parse(text)).toEqual({ hidden: false }) },
  { path: "/api/account/first-steps", method: "PUT", ...account, tables: [userProfiles],
    prepare: () => ({ body: { hidden: true } }), verify: (text) => expect(JSON.parse(text)).toEqual({ hidden: true }) },
  { path: "/api/account/onboarding/resume", method: "PUT", ...account, tables: [onboardingResume],
    prepare: () => ({ body: { audience: "church", goal: "giving", ministryName: "Synthetic Chapel", step: "plan" } }),
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ ministryName: "Synthetic Chapel", step: "plan" }) },
  { path: "/api/account/onboarding/resume", method: "DELETE", ...account, tables: [onboardingResume],
    verify: (text) => expect(JSON.parse(text)).toEqual({ cleared: true }) },
  { path: "/api/account/onboarding", method: "POST", ...account, tables: profileTables,
    prepare: (_, __, actor) => ({ body: { action: "save", ...profile(actor) } }),
    verify: (text, _, actor) => expect(JSON.parse(text)).toMatchObject({ email: email(actor.user!), onboarding: "completed" }) },
  { path: "/api/account/community-calendar", method: "GET", ...account,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ active: false, createdAt: null }) },
  { path: "/api/account/community-calendar", method: "POST", ...account, tables: [userProfiles],
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ active: true, url: expect.stringMatching(/\.ics$/) }) },
  { path: "/api/account/community-calendar", method: "DELETE", ...account, tables: [userProfiles],
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ active: false, createdAt: null }) },
  { path: "/api/account/data", method: "POST", ...account, tables: [accountExportRequests],
    prepare: (fixture, _, actor) => ({ excluded: fixture.actors.filter((other) => other.user && other !== actor).map((other) => email(other.user!)) }),
    verify: (text, _, actor) => expect(JSON.parse(text)).toMatchObject({ format: "harvest-your-data", account: { id: actor.user, email: email(actor.user!) } }) },
  { path: "/api/account/delete", method: "GET", ...account,
    verify: (text, records, actor) => {
      const ids = JSON.parse(text).ownershipTransfers.map(({ id }: { id: string }) => id);
      expect(ids).toEqual(actor.label === "owner" ? [records.tenant] : actor.label === "other ministry" ? [records.other] : []);
    } },
  { path: "/api/workspaces", method: "GET", ...account,
    verify: (text, records, actor) => {
      const ids = JSON.parse(text).map(({ tenantId }: { tenantId: string }) => tenantId);
      expect(ids).toEqual(actor.label === "non-member" ? [] : actor.label === "other ministry" ? [records.other] : [records.tenant]);
    } },
  // One owned ministry per account (17 Dec 2026): the two owners are refused; every other signed-in person creates one.
  { path: "/api/workspaces", method: "POST", ...account, tables: [workspaces, workspaceMembers], status: 201,
    statusFor: (actor) => (ownsMinistry(actor) ? 409 : undefined),
    prepare: (_, __, actor) => ({ body: { name: workspaceName(actor), audience: "church" } }),
    verify: (text, _, actor) => expect(JSON.parse(text)).toMatchObject(ownsMinistry(actor) ? { error: "You already own a ministry. Each account can own one ministry." } : { name: workspaceName(actor) }) },
];
