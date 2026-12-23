import { createHash } from "node:crypto";
import { laterToday } from "./demo-event-times";
import { eq } from "drizzle-orm";
import type { Database } from "../src/db/request";
import { users, workspaceMembers } from "../src/db/schema";
import type { Audience } from "../src/lib/audience";
import { createWorkspace, listWorkspaces, putMember } from "../src/server/workspaces";
import { createContact, recordConsent } from "../src/server/contacts";
import { createCompany } from "../src/server/companies";
import { createFieldDefinition, patchRecordFields } from "../src/server/crm-fields";
import { setContactStar } from "../src/server/crm-stars";
import { createTask, listNotifications } from "../src/server/crm-tasks";
import { createTaskProject } from "../src/server/task-projects";
import { createFundraising, recordGift, updateFundraising } from "../src/server/fundraising";
import { createCommunity, listCategories, publishCommunity, updateCommunity } from "../src/server/communities";
import { savePost } from "../src/server/community-forum";
import { saveEvent, transitionEvent } from "../src/server/events";
import { withTenant } from "../src/server/tenancy";
import type { MailMessage } from "../src/server/mail/port";

/**
 * Demo ministry for screenshots (founder, 4 Dec 2026): "Grace Community Church" with about forty made-up people, tags, organizations, stars,
 * sixty days of gifts, communities, notifications, tasks with projects, posts and events. Test and development databases only (the gate in
 * demo-ministry-gate.ts). Every record goes through the app's own services as a member of the ministry, so permissions, row-level security and
 * audits apply as in real use. The direct writes are the demo admin's account row (the sign-in flow would create it) and, when the caller asks
 * for it, back-dating the people's "added" dates so the Contacts trend line has sixty days to draw. Every email is @example.invalid; nothing
 * is sent and no real provider is called.
 */
export const DEMO_MINISTRY = "Grace Community Church";
const NAMESPACE = "harvest-demo-ministry-v1";
/** A stable uuid per name, so ids and addresses read the same on every run. */
export const demoUuid = (name: string) => {
  const hex = createHash("sha256").update(`${NAMESPACE}:${name}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

const first = ["Maria", "Andrei", "Daniel", "Elena", "Samuel", "Ruth", "David", "Ana", "Mihai", "Grace", "Peter", "Lydia", "Paul", "Ioana", "Mark",
  "Sarah", "Victor", "Esther", "Luca", "Miriam", "John", "Naomi", "Tudor", "Hannah", "Ezra", "Clara", "Simon", "Leah", "Adrian", "Joy",
  "Silas", "Irina", "Caleb", "Martha", "Radu", "Phoebe", "Noah", "Eva", "Timothy", "Dora"];
const last = ["Ionescu", "Pop", "Stan", "Radu", "Martin", "Bell", "Moore", "Dumitru", "Lupu", "Hart", "Webb", "Carter", "Neagu", "Florea", "Reed",
  "Grant", "Matei", "Shaw", "Barbu", "Cole", "Rusu", "Ward", "Oprea", "Ellis", "Toma", "Hayes", "Munteanu", "Price", "Sava", "Lane",
  "Iordache", "Fox", "Vasile", "Holt", "Marin", "Dean", "Nistor", "Page", "Costea", "Rhodes"];
export const demoOrganizations = ["Hope Church", "Mission Collective", "Bridge Ministry", "City Food Bank", "Youth Network"] as const;
export const demoTags = [{ value: "partner", label: "Partner" }, { value: "volunteer", label: "Volunteer" }, { value: "leader", label: "Leader" }] as const;
/** Partner most, then Volunteer, then Leader, so the phone chips read All / Partner / Volunteer / Starred. Some people have no tag. */
const tagOf = (index: number) => (index % 10 < 4 ? "partner" : index % 10 < 7 ? "volunteer" : index % 10 < 8 ? "leader" : null);
export const demoPeople = first.map((given, index) => {
  const name = `${given} ${last[index]}`;
  return { name, email: `${demoUuid(`person-${index}`).slice(0, 8)}.${given.toLowerCase()}@example.invalid`, tag: tagOf(index),
    organization: index % 7 === 6 ? null : demoOrganizations[index % demoOrganizations.length], starred: [0, 2, 5, 11, 17].includes(index),
    /** Days ago the person was added (back-dated only when the caller passes an admin connection). */ addedDaysAgo: Math.round((index * 59) / (first.length - 1)) };
});
export const demoAdmin = { id: demoUuid("admin"), name: "Ruth Bell (demo)", email: `${demoUuid("admin").slice(0, 8)}.ruth@example.invalid` };
export const demoCommunities = [
  { name: "Grace Youth", slug: "grace-youth", tagline: "Young people growing in faith together." },
  { name: "Prayer Room", slug: "prayer-room", tagline: "Share requests and pray for one another." },
  { name: "Discipleship", slug: "discipleship", tagline: "Weekly study and mentoring." },
] as const;

const day = (now: Date, offset: number) => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
const at = (now: Date, offsetDays: number, hour: number, minute = 0) => {
  const date = new Date(now.getTime() + offsetDays * 86_400_000);
  date.setUTCHours(hour, minute, 0, 0);
  return date.toISOString();
};
/** A moment that already happened: `at()` clamped to `now`, so same-day history is never in the future early in the UTC day. */
const pastAt = (now: Date, offsetDays: number, hour: number, minute = 0) => {
  const time = new Date(at(now, offsetDays, hour, minute));
  return new Date(Math.min(time.getTime(), now.getTime())).toISOString();
};
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

/** Sample mail threads for the Office screens, written only into the in-memory fake mail provider (never sent). */
export function demoMailThreads(account = "account-1"): MailMessage[] {
  const from = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.invalid`;
  return [
    { ref: "demo-message-1", threadRef: "demo-thread-1", subject: "Sunday gathering: final details", body: "The welcome team is ready for Sunday. Could you confirm who leads the opening prayer?", from: from("Daniel Stan"), to: [account], labelRefs: ["inbox"] },
    { ref: "demo-message-2", threadRef: "demo-thread-2", subject: "Partnership conversation", body: "Thank you for meeting with us. We would like to support the winter outreach together.", from: from("Hope Church"), to: [account], labelRefs: ["inbox"] },
    { ref: "demo-message-3", threadRef: "demo-thread-3", subject: "November ministry report", body: "The report is ready for your review, with attendance and volunteer hours.", from: from("Elena Radu"), to: [account], labelRefs: ["inbox"] },
    { ref: "demo-message-4", threadRef: "demo-thread-4", subject: "Volunteering on Sunday evenings", body: "I am available on Sunday evenings and happy to help the welcome team.", from: from("Andrei Pop"), to: [account], labelRefs: ["inbox"] },
  ];
}
/** Sample calendar events for the Office screens, for the in-memory fake calendar provider. */
export function demoCalendarEvents(now: Date) {
  return [
    { title: "Team prayer", start: at(now, 1, 7), end: at(now, 1, 7, 45), attendees: [demoPeople[0].email, demoPeople[2].email] },
    { title: "Leadership meeting", start: at(now, 3, 12, 30), end: at(now, 3, 13, 30), attendees: [demoPeople[5].email] },
    { title: "Volunteer training", start: at(now, 6, 16), end: at(now, 6, 18), attendees: [demoPeople[1].email, demoPeople[3].email] },
  ];
}

/** Writes the sample mail and calendar data through the fake providers' own test seams (nothing leaves the process). */
export async function seedDemoOffice(mail: { seedMessage(account: string, message: MailMessage): void },
  calendar: { createEvent(credential: { secret: string }, input: { accountRef: string; idempotencyKey: string; start: string; end: string; title: string; attendees: string[]; createMeetingLink?: boolean }): Promise<unknown> },
  now: Date, account = "account-1", credential = { secret: "fake-credential" }) {
  for (const message of demoMailThreads(account)) mail.seedMessage(account, message);
  for (const [index, event] of demoCalendarEvents(now).entries()) {
    await calendar.createEvent(credential, { accountRef: account, idempotencyKey: `demo-calendar-${index}`, ...event, createMeetingLink: false });
  }
  return { mailThreads: demoMailThreads(account).length, calendarEvents: demoCalendarEvents(now).length };
}

export type DemoSummary = { tenantId: string; people: number; organizations: number; starred: number; gifts: number; communities: number; posts: number; tasks: number; projects: number; events: number; notifications: number; backdated: boolean };
export type DemoAdmin = { query(text: string, values?: unknown[]): Promise<unknown> };

/**
 * Creates the demo ministry for `ownerId` (an existing synthetic account) and returns its id and counts. Refuses when that owner already has a
 * ministry with the demo name, so a second run adds nothing. `admin`, when given (a privileged connection to the same local test database), only
 * back-dates the demo people's added dates.
 */
export async function seedDemoMinistry(db: Database, ownerId: string, options: { now?: Date; admin?: DemoAdmin; slugSuffix?: string; ministry?: { name: string; audience: Audience }; /** Pictures shown to people (onboarding): "Hope Church", everyday addresses and no words about demos. */ presentation?: boolean } = {}): Promise<DemoSummary> {
  const now = options.now ?? new Date();
  const shown = options.presentation === true, say = (plain: string, demo: string) => (shown ? plain : demo);
  const organization = (name: string) => (shown && name === "Hope Church" ? "Riverside Chapel" : name);
  const ministry = options.ministry ?? { name: say("Hope Church", DEMO_MINISTRY), audience: "church" as const };
  const existing = (await listWorkspaces(db, ownerId)).filter((row) => row.name === ministry.name && row.createdBy === ownerId);
  if (existing.length) throw new Error("DEMO_SEED_ALREADY_SEEDED");
  const tenant = (await createWorkspace(db, ownerId, ministry.name, ministry.audience, "UTC")).tenantId;

  // A second staff member, so assigned tasks raise real notifications for the owner.
  await db.insert(users).values({ ...demoAdmin, name: say("Ruth Bell", demoAdmin.name), emailVerified: true }).onConflictDoNothing({ target: users.id });
  const members = await withTenant(db, ownerId, tenant, "workspace:read", (tx, tenantId) =>
    tx.select({ userId: workspaceMembers.userId }).from(workspaceMembers).where(eq(workspaceMembers.tenantId, tenantId)));
  if (!members.some((row) => row.userId === demoAdmin.id)) await putMember(db, ownerId, tenant, demoAdmin.email, "admin");

  // People: tags are a ministry-defined multi-select field (Harvest has no built-in tags), organizations are CRM organizations.
  const field = await createFieldDefinition(db, ownerId, tenant, { objectType: "person", label: "Tags", key: "tags", type: "multi_select", options: demoTags.map((tag) => ({ ...tag })) });
  const organizations = new Map<string, string>();
  for (const name of demoOrganizations) organizations.set(name, (await createCompany(db, ownerId, tenant, { name: organization(name), domain: "" })).id);
  const people: { id: string; name: string }[] = [];
  for (const [index, person] of demoPeople.entries()) {
    const company = person.organization ? organizations.get(person.organization) : undefined;
    const created = await createContact(db, ownerId, tenant, { name: person.name, email: shown ? `${person.name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com` : person.email, ...(company ? { companyId: company } : {}),
      ...(shown && person.name === "Daniel Stan" ? { phone: "+447700900123", social: "@danielstan" } : {}) }) as { id: string; version: number };
    people.push({ id: created.id, name: person.name });
    if (person.tag) await patchRecordFields(db, ownerId, tenant, "person", created.id, { values: { [field.key]: [person.tag] }, version: created.version });
    if (person.starred) await setContactStar(db, ownerId, tenant, created.id, { starred: true });
    if (index % 3 === 0) await recordConsent(db, ownerId, tenant, created.id, { noticeVersion: "notice-v1", purpose: "newsletter", channel: "email", status: "granted",
      source: "Demo data", evidence: "Synthetic consent for screenshots only.", occurredAt: pastAt(now, -person.addedDaysAgo, 9) });
  }
  let backdated = false;
  if (options.admin) {
    for (const [index, person] of people.entries()) {
      await options.admin.query("update public.contacts set created_at = $3 where tenant_id = $1 and id = $2", [tenant, person.id, pastAt(now, -demoPeople[index].addedDaysAgo, 10)]);
    }
    backdated = true;
  }

  // Giving: one fund with gifts on most days of the last sixty, so the weekly trend line draws.
  let fund = await createFundraising(db, ownerId, tenant, { title: "General fund", summary: say("Everyday giving for the work of the church.", "Demo fund for screenshots."), goalCents: "1500000", currency: "EUR" }, `demo-${tenant}-fund`);
  if (fund.status === "draft") fund = await updateFundraising(db, ownerId, tenant, fund.id, { version: fund.version, action: "open" });
  let gifts = 0;
  for (let offset = 59; offset >= 0; offset -= 2) {
    const supporter = people[(offset * 7) % people.length];
    const amount = 2500 + ((offset * 1337) % 9) * 1250 + (offset < 20 ? 2500 : 0);
    await recordGift(db, ownerId, tenant, fund.id, { amountCents: String(amount), giftDate: day(now, -offset), contactId: supporter.id, methodLabel: say("Bank transfer", "Bank transfer (demo)"), confirmed: true },
      `demo-${tenant}-gift-${offset}`);
    gifts++;
  }

  // Communities with a few posts each; no uploaded picture (the Home tiles show initials).
  let posts = 0;
  const suffix = options.slugSuffix ?? tenant.slice(0, 6);
  for (const spec of demoCommunities) {
    const slug = `${spec.slug}-${suffix}`;
    const community = await createCommunity(db, ownerId, tenant, { name: spec.name, slug, tagline: spec.tagline });
    const current = await updateCommunity(db, ownerId, tenant, community.id, { version: community.version, visibility: "unlisted", allowOpen: true, description: shown ? spec.tagline : `${spec.tagline} Demo community; every person and message here is invented.` });
    await publishCommunity(db, ownerId, tenant, community.id, { version: current.version, published: true });
    const category = (await listCategories(db, ownerId, tenant, community.id))[0].id;
    for (const title of ["Welcome to the community", "This week's prayer and praise"]) {
      await savePost(db, ownerId, slug, { categoryId: category, title, body: doc(shown ? (title.startsWith("Welcome") ? "So glad you are here. Tell us your name and one thing we can pray for." : "What has God done this week? Share it, and bring your requests.") : `${title}. Demo text for screenshots.`) });
      posts++;
    }
  }

  // Tasks and projects: the owner's own due work (Today's focus) and tasks the demo admin assigns to the owner (notifications).
  const projects = [await createTaskProject(db, ownerId, tenant, { name: "Sunday service" }), await createTaskProject(db, ownerId, tenant, { name: "Winter outreach" })];
  const tasks = [
    { by: ownerId, title: "Prepare Sunday update", dueAt: at(now, 0, 23, 0), projectId: projects[0].id, contactId: people[0].id },
    { by: ownerId, title: "Call the new family", dueAt: at(now, -1, 10), contactId: people[3].id },
    { by: demoAdmin.id, title: "Review the giving report", dueAt: at(now, 0, 22), projectId: projects[1].id },
    { by: demoAdmin.id, title: "Confirm volunteers for the food drive", dueAt: at(now, 2, 12), projectId: projects[1].id },
    { by: demoAdmin.id, title: "Welcome Andrei to the team", dueAt: at(now, 4, 12), contactId: people[1].id },
    { by: ownerId, title: "Plan the youth retreat", dueAt: at(now, 9, 12), projectId: projects[0].id },
  ];
  for (const task of tasks) {
    const { by, ...input } = task;
    await createTask(db, by, tenant, { ...input, assigneeUserId: ownerId, priority: "none" });
  }

  // Events: one later today (Today's focus) and two in the coming weeks, published.
  let events = 0;
  for (const [index, event] of [{ title: "Evening prayer", ...laterToday(now) },
    { title: "Sunday gathering", startsAt: at(now, 3, 17), endsAt: at(now, 3, 19) }, { title: "Christmas concert", startsAt: at(now, 18, 18), endsAt: at(now, 18, 20) }].entries()) {
    const id = demoUuid(`event-${tenant}-${index}`);
    const saved = await saveEvent(db, ownerId, tenant, id, { version: 0, title: event.title, description: say("Everyone is welcome. Bring a friend.", "Demo event for screenshots."), timeZone: "UTC", startsAt: event.startsAt, endsAt: event.endsAt, capacity: 120, location: "Main hall (demo)" });
    if (saved.outcome !== "ok") throw new Error("DEMO_SEED_STEP_FAILED:event");
    await transitionEvent(db, ownerId, tenant, id, { action: "publish", version: saved.event.version });
    events++;
  }

  // Reading the owner's notices also tops up their due-task notices, as the bell does.
  const notifications = (await listNotifications(db, ownerId, tenant)).items.length;
  return { tenantId: tenant, people: people.length, organizations: organizations.size, starred: demoPeople.filter((person) => person.starred).length, gifts,
    communities: demoCommunities.length, posts, tasks: tasks.length, projects: projects.length, events, notifications, backdated };
}
