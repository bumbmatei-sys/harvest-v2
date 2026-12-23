import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCampaign } from "../../src/server/campaigns";
import { createDoc } from "../../src/server/docs";
import { createBlogPost, getBlogPost, saveBlogPost } from "../../src/server/blog";
import { saveEvent } from "../../src/server/events";
import { createCatalogItem, getCatalogDraft } from "../../src/server/free-catalog";
import { createLinkedDraft, draftOrigins, draftsFrom } from "../../src/server/linked-drafts";
import { getCampaign } from "../../src/server/newsletter-campaigns/campaigns";
import { isEmailDocument } from "../../src/lib/email/blocks";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let article: string;
const db = () => fixture.db;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));
const words = (text: string) => ({ type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const idIn = (href: string) => href.split(/[=/]/).at(-1)!;
const make = (target: string, over: Record<string, unknown> = {}, user = people.owner, tenant = people.tenant) =>
  createLinkedDraft(db(), user, tenant, { source: "article", sourceId: article, target, requestId: randomUUID(), ...over });
const from = () => draftsFrom(db(), people.owner, people.tenant, { source: "article", sourceId: article });

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "linked");
  article = (await createBlogPost(db(), people.owner, people.tenant, { title: "Hope for the week", body: words("We meet on Sunday.") })).id;
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await fixture?.close(); });

describe("a draft made from a record", () => {
  it("makes a social, newsletter and lesson draft in their own modules, once per request", async () => {
    const social = await make("social");
    expect(social.href).toContain("/social/compose?draft=");
    const post = (await fixture.admin.query("select status, document from social_drafts where id=$1", [idIn(social.href)])).rows[0];
    expect(post.status).toBe("draft");
    expect(post.document.content).toBe("Hope for the week\n\nWe meet on Sunday.");
    expect(post.document.connectionIds).toEqual([]);

    const requestId = randomUUID();
    const letter = await make("newsletter", { requestId });
    expect(await make("newsletter", { requestId })).toEqual(letter);
    const campaign = await getCampaign(db(), people.owner, people.tenant, idIn(letter.href));
    expect(campaign).toMatchObject({ state: "draft", subject: "Hope for the week", selection: { listIds: [], segmentIds: [] } });
    // The editor's own format, so opening the draft keeps the words.
    expect(isEmailDocument(campaign.content)).toBe(true);
    expect(JSON.stringify(campaign.content)).toContain("We meet on Sunday.");
    expect(JSON.stringify(campaign.content)).toContain("Hello {{firstName}},");
    expect((await fixture.admin.query("select count(*)::int as n from newsletter_campaigns where tenant_id=$1", [people.tenant])).rows[0].n).toBe(1);

    const lesson = await make("lesson");
    const course = await getCatalogDraft(db(), people.owner, people.tenant, idIn(lesson.href));
    expect(course).toMatchObject({ state: "draft", title: "Hope for the week" });
    expect("lessons" in course && course.lessons.map((row) => [row.title, row.published])).toEqual([["Hope for the week", false]]);
  });

  it("adds a lesson to a chosen draft course without changing the lessons already there", async () => {
    const existing = await createCatalogItem(db(), people.owner, people.tenant, { kind: "course", title: "Foundations", slug: "foundations-linked",
      lessons: [{ title: "Welcome", body: words("Start here."), published: true }] });
    await make("lesson", { courseId: existing.id });
    const course = await getCatalogDraft(db(), people.owner, people.tenant, existing.id);
    expect("lessons" in course && course.lessons.map((row) => [row.title, row.published])).toEqual([["Welcome", true], ["Hope for the week", false]]);
  });

  it("says when the source changed and never changes the draft", async () => {
    const before = await from();
    expect(before.drafts).toHaveLength(4);
    expect(before.drafts.every((draft) => !draft.changed)).toBe(true);
    expect(before.courses.map((course) => course.title)).toContain("Foundations");
    const stored = async () => (await fixture.admin.query("select document from social_drafts where tenant_id=$1", [people.tenant])).rows;
    const drafts = await stored();
    const { post } = await getBlogPost(db(), people.owner, people.tenant, article);
    await saveBlogPost(db(), people.owner, people.tenant, article, { version: post.version, title: post.title, body: words("We meet on Saturday."), slug: post.slug,
      excerpt: post.excerpt, coverFileId: post.coverFileId, shareFileId: post.shareFileId, seoTitle: post.seoTitle, seoDescription: post.seoDescription, harvestPage: post.harvestPage });
    expect((await from()).drafts.every((draft) => draft.changed)).toBe(true);
    expect(await stored()).toEqual(drafts);
    const social = before.drafts.find((draft) => draft.target === "social")!;
    const origin = await draftOrigins(db(), people.owner, people.tenant, { target: "social", targetId: idIn(social.href) });
    expect(origin.origins).toEqual([expect.objectContaining({ source: "article", title: "Hope for the week", changed: true, href: `/workspaces/${people.tenant}/blog/${article}` })]);
  });

  it("copies an event and keeps other ministries and people without the module out", async () => {
    const event = randomUUID();
    await saveEvent(db(), people.owner, people.tenant, event, { version: 0, title: "Youth night", description: "Bring a friend.", timeZone: "Europe/Bucharest",
      startsAt: "2027-03-06T18:00:00+02:00", endsAt: "2027-03-06T20:00:00+02:00", capacity: null, joinUrl: null, location: "The hall" });
    const made = await make("social", { source: "event", sourceId: event });
    const post = (await fixture.admin.query("select document from social_drafts where id=$1", [idIn(made.href)])).rows[0];
    expect(post.document.content).toBe("Youth night\n\nSaturday, March 6, 2027 at 6:00 PM\n\nThe hall\n\nBring a friend.");
    for (const user of [people.member, people.viewer, people.outsider]) {
      expect(await status(make("social", {}, user))).toBeGreaterThanOrEqual(403);
      expect(await status(draftsFrom(db(), user, people.tenant, { source: "article", sourceId: article }))).toBeGreaterThanOrEqual(403);
      const origins = draftOrigins(db(), user, people.tenant, { target: "social", targetId: idIn(made.href) });
      expect(await status(origins)).toBeGreaterThanOrEqual(403);
    }
    // Another ministry cannot use this article as its own source.
    expect(await status(make("social", {}, people.outsider, people.other))).toBe(404);
    expect(await status(make("social", { source: "doc", sourceId: randomUUID() }))).toBe(404);
  });

  it("copies a document page and a project", async () => {
    const doc = await createDoc(db(), people.owner, people.tenant, { title: "Sunday sermon" });
    const page = (await fixture.admin.query("select id from doc_pages where doc_id=$1 limit 1", [doc.id])).rows[0].id as string;
    await fixture.admin.query("update doc_pages set title='Sunday sermon', content=$2 where id=$1", [page, JSON.stringify(words("Grace first."))]);
    const fromDoc = await make("lesson", { source: "doc", sourceId: doc.id });
    const course = await getCatalogDraft(db(), people.owner, people.tenant, idIn(fromDoc.href));
    expect(course).toMatchObject({ title: "Sunday sermon" });
    const project = await createCampaign(db(), people.owner, people.tenant, { name: "Winter outreach", type: "conference" }, randomUUID());
    const fromProject = await make("social", { source: "project", sourceId: project.id });
    const post = (await fixture.admin.query("select document from social_drafts where id=$1", [idIn(fromProject.href)])).rows[0];
    expect(post.document.content.startsWith("Winter outreach")).toBe(true);
    // A private document of the owner stays closed to someone without access to it.
    expect((await draftsFrom(db(), people.owner, people.tenant, { source: "doc", sourceId: doc.id })).drafts).toHaveLength(1);
    expect(await status(draftsFrom(db(), people.member, people.tenant, { source: "doc", sourceId: doc.id }))).toBe(404);
  });

});
