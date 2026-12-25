import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCampaign } from "../../src/server/campaigns";
import { createDoc } from "../../src/server/docs";
import { changeBlogPostState, createBlogPost, getBlogPost, saveBlogPost } from "../../src/server/blog";
import { saveEvent } from "../../src/server/events";
import { setEventPublicPage } from "../../src/server/public-events";
import { createCatalogItem, getCatalogDraft } from "../../src/server/free-catalog";
import { createLinkedDraft, draftOrigins, draftsFrom, rememberedLines, sourceLines } from "../../src/server/linked-drafts";
import { maxLines } from "../../src/lib/linked-drafts";
import { changeLinkedDraft, sourceChange } from "../../src/server/linked-draft-changes";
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
const idIn = (href: string) => href.replace(/\?step=content$/, "").split(/[=/]/).at(-1)!;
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
    await setEventPublicPage(db(), people.owner, people.tenant, event, { listed: true, online: false, showLocation: true });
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

describe("when the source changes", () => {
  const at = (day: string) => ({ timeZone: "Europe/Bucharest", startsAt: `${day}T18:00:00+02:00`, endsAt: `${day}T20:00:00+02:00`, capacity: null, joinUrl: null });
  const first = { title: "Prayer night", description: "Bring a friend.\nCome early.", location: "The hall", ...at("2027-03-06") };
  async function start(target: "social" | "newsletter" | "lesson") {
    const event = randomUUID();
    await saveEvent(db(), people.owner, people.tenant, event, { version: 0, ...first });
    await setEventPublicPage(db(), people.owner, people.tenant, event, { listed: true, online: false, showLocation: true });
    await make(target, { source: "event", sourceId: event });
    const list = async () => (await draftsFrom(db(), people.owner, people.tenant, { source: "event", sourceId: event })).drafts[0];
    const linked = await list();
    const change = (over: Partial<typeof first>, version = 1) => saveEvent(db(), people.owner, people.tenant, event, { version, ...first, ...over });
    const show = () => sourceChange(db(), people.owner, people.tenant, { linkId: linked.id });
    let undo: unknown;
    const act = async (action: "use" | "keep" | "undo", seen?: string) => {
      const done = await changeLinkedDraft(db(), people.owner, people.tenant,
        { action, linkId: linked.id, ...(action === "undo" ? { undo } : { seen: seen ?? (await show()).seen }) });
      undo = done.undo;
      return done;
    };
    const listed = (showLocation: boolean) => setEventPublicPage(db(), people.owner, people.tenant, event, { listed: true, online: false, showLocation });
    return { event, id: idIn(linked.href), href: linked.href, change, show, act, list, listed };
  }
  const document = async (id: string) => (await fixture.admin.query("select document from social_drafts where id=$1", [id])).rows[0].document.content as string;
  const rewrite = (id: string, edit: (text: string) => string) => fixture.admin.query(
    "update social_drafts set document = jsonb_set(document, '{content}', to_jsonb($2::text)), version = version + 1 where id=$1", [id, edit("")]);

  it("shows what changed, old and new, and marks what the person edited", async () => {
    const run = await start("social");
    const content = await document(run.id);
    await rewrite(run.id, () => content.replace("Come early.", "Come at five."));
    await run.change({ title: "Evening of prayer", location: "The chapel", description: "Bring a friend.\nDoors open early." });
    expect((await run.show()).changes.map((row) => [row.part, row.old, row.now, row.edited])).toEqual([
      ["title", "Prayer night", "Evening of prayer", false],
      ["place", "The hall", "The chapel", false],
      ["text", null, "Doors open early.", true],
    ]);
  });

  it("uses the new text only where the words came from the source, and Undo brings the draft back", async () => {
    const run = await start("social");
    const mine = (await document(run.id)).replace("Come early.", "Come at five.") + "\n\nSee you there!";
    await rewrite(run.id, () => mine);
    await run.change({ title: "Evening of prayer", location: "The chapel", description: "Bring a friend.\nDoors open early." });
    await run.act("use");
    expect(await document(run.id)).toBe("Evening of prayer\n\nSaturday, March 6, 2027 at 6:00 PM\n\nThe chapel\n\nBring a friend.\n\nCome at five.\n\nSee you there!");
    expect((await run.list()).changed).toBe(false);
    await run.act("undo");
    expect(await document(run.id)).toBe(mine);
    expect((await run.list()).changed).toBe(true);
  });

  it("never cuts the end of what the person wrote", async () => {
    const run = await start("social");
    const mine = (await document(run.id)) + "\n\n" + "word ".repeat(700) + "MY ENDING";
    await rewrite(run.id, () => mine);
    await run.change({ location: "The much longer name of the chapel down the road" });
    await run.act("use");
    expect((await document(run.id)).endsWith("MY ENDING")).toBe(true);
    await run.act("undo");
    expect(await document(run.id)).toBe(mine);
  });

  it("compares, remembers and undoes by one line limit", () => {
    const long = { title: "Long", time: null, place: null, text: Array.from({ length: 1500 }, (_, n) => `line ${n}`) };
    expect(sourceLines(people.tenant, long)).toHaveLength(maxLines);
    expect(rememberedLines(people.tenant, long)).toHaveLength(maxLines);
  });

  it("does not undo over words typed afterwards", async () => {
    const run = await start("social");
    await run.change({ location: "The chapel" });
    await run.act("use");
    await rewrite(run.id, () => "Typed afterwards.");
    expect(await status(run.act("undo"))).toBe(409);
    expect(await document(run.id)).toBe("Typed afterwards.");
  });

  it("hides the notice with Keep my draft until the next change", async () => {
    const run = await start("social");
    const before = await document(run.id);
    await run.change({ location: "The chapel" });
    await run.act("keep");
    expect((await run.list()).changed).toBe(false);
    expect(await document(run.id)).toBe(before);
    await run.act("undo");
    expect((await run.list()).changed).toBe(true);
    await run.act("keep");
    await run.change({ location: "The garden" }, 2);
    expect((await run.list()).changed).toBe(true);
    // The comparison is still with the words the draft carries, not with the dismissed ones.
    expect((await run.show()).changes).toEqual([expect.objectContaining({ part: "place", old: "The hall", now: "The garden" })]);
  });

  it("refuses when the source changed again after it was shown, and for people without access", async () => {
    const run = await start("social");
    await run.change({ location: "The chapel" });
    const { seen } = await run.show();
    await run.change({ location: "The garden" }, 2);
    expect(await status(run.act("use", seen))).toBe(409);
    const [linked] = [await run.list()];
    for (const user of [people.member, people.viewer, people.outsider]) {
      expect(await status(sourceChange(db(), user, people.tenant, { linkId: linked.id }))).toBeGreaterThanOrEqual(403);
      expect(await status(changeLinkedDraft(db(), user, people.tenant, { action: "keep", linkId: linked.id, seen }))).toBeGreaterThanOrEqual(403);
    }
  });

  it("brings the new words into a newsletter and into a lesson", async () => {
    const letter = await start("newsletter");
    await letter.change({ title: "Evening of prayer", location: "The chapel" });
    await letter.act("use");
    const campaign = await getCampaign(db(), people.owner, people.tenant, letter.id);
    expect(campaign).toMatchObject({ subject: "Evening of prayer", name: "Evening of prayer" });
    expect(JSON.stringify(campaign.content)).toContain("The chapel");
    expect(JSON.stringify(campaign.content)).not.toContain("The hall");
    expect(JSON.stringify(campaign.content)).toContain("Hello {{firstName}},");

    const lesson = await start("lesson");
    await lesson.change({ title: "Evening of prayer", location: "The chapel" });
    await lesson.act("use");
    const course = await getCatalogDraft(db(), people.owner, people.tenant, lesson.id);
    expect(course).toMatchObject({ title: "Evening of prayer" });
    expect("lessons" in course && course.lessons[0].title).toBe("Evening of prayer");
    expect("lessons" in course && JSON.stringify(course.lessons[0].body)).toContain("The chapel");
    await lesson.act("undo");
    expect(await getCatalogDraft(db(), people.owner, people.tenant, lesson.id)).toMatchObject({ title: "Prayer night" });
  });

  it("keeps only ids and fingerprints, never the source's words or an earlier draft", async () => {
    const run = await start("social");
    await run.change({ location: "The chapel" });
    await run.act("use");
    const rows = (await fixture.admin.query("select * from linked_drafts where tenant_id=$1", [people.tenant])).rows;
    expect(JSON.stringify(rows)).not.toMatch(/Prayer night|Bring a friend|The hall|The chapel|Hope for the week/);
  });

  it("takes the place out when it is no longer shown publicly", async () => {
    const run = await start("social");
    await run.listed(false);
    expect((await run.list()).changed).toBe(true);
    const view = await run.show();
    expect(view.placeHidden).toBe(true);
    expect(view.changes.map((row) => [row.part, row.old, row.now])).toEqual([["place", "The hall", null]]);
    await run.act("use");
    expect(await document(run.id)).not.toContain("The hall");
  });
});

describe("what goes into a draft", () => {
  it("leaves out a place that is not shown publicly, and says so", async () => {
    for (const page of [null, { listed: true, showLocation: false }, { listed: false, showLocation: true }]) {
      const event = randomUUID();
      await saveEvent(db(), people.owner, people.tenant, event, { version: 0, title: "Home group", description: "", location: "7 Private Road",
        timeZone: "UTC", startsAt: "2027-03-06T18:00:00Z", endsAt: "2027-03-06T20:00:00Z", capacity: null, joinUrl: null });
      if (page) await setEventPublicPage(db(), people.owner, people.tenant, event, { online: false, ...page });
      const made = await make("social", { source: "event", sourceId: event });
      const post = (await fixture.admin.query("select document from social_drafts where id=$1", [idIn(made.href)])).rows[0];
      expect(post.document.content).not.toContain("7 Private Road");
      expect((await draftsFrom(db(), people.owner, people.tenant, { source: "event", sourceId: event })).placeHidden).toBe(true);
    }
  });

  it("makes one draft when the same request arrives twice at once", async () => {
    const count = async () => (await fixture.admin.query("select count(*)::int as n from social_drafts where tenant_id=$1", [people.tenant])).rows[0].n as number;
    const before = await count(), requestId = randomUUID();
    const [one, two] = await Promise.all([make("social", { requestId }), make("social", { requestId })]);
    expect(one).toEqual(two);
    expect(await count()).toBe(before + 1);
  });

  it("keeps a mentioned name as plain words", async () => {
    const mention = { type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text: "Thank you " },
      { type: "mention", attrs: { kind: "person", id: "p1", label: "Ana Pop" } }, { type: "text", text: " for serving." }] }] };
    const post = await createBlogPost(db(), people.owner, people.tenant, { title: "Thanks", body: mention });
    const made = await make("social", { sourceId: post.id });
    const draft = (await fixture.admin.query("select document from social_drafts where id=$1", [idIn(made.href)])).rows[0];
    expect(draft.document.content).toBe("Thanks\n\nThank you Ana Pop for serving.");
  });
});

describe("article, workbook and report drafts (U07-03)", () => {
  it("makes each in its own module, only from a source it fits, and asks about names before such an article goes out", async () => {
    const project = (await createCampaign(db(), people.owner, people.tenant, { name: "Harvest week", type: "conference", description: "Three evenings of teaching." }, randomUUID())).id;
    const fromProject = (target: string) => createLinkedDraft(db(), people.owner, people.tenant, { source: "project", sourceId: project, target, requestId: randomUUID() });
    expect((await draftsFrom(db(), people.owner, people.tenant, { source: "project", sourceId: project })).targets).toEqual(expect.arrayContaining(["article", "workbook", "report"]));
    expect((await from()).targets).not.toContain("article");
    expect((await from()).targets).not.toContain("report");
    expect(await status(make("report"))).toBe(404);
    for (const target of ["workbook", "report"] as const) {
      const made = await fromProject(target);
      expect(made.href).toContain("/docs/");
      const page = (await fixture.admin.query("select title, content from doc_pages where doc_id=$1", [idIn(made.href)])).rows[0];
      expect(page.title).toBe(`Harvest week ${target}`);
      expect(JSON.stringify(page.content)).toContain("Three evenings of teaching.");
    }
    const made = await fromProject("article");
    const id = idIn(made.href);
    const { post } = await getBlogPost(db(), people.owner, people.tenant, id);
    expect(post.status).toBe("draft");
    const saved = await saveBlogPost(db(), people.owner, people.tenant, id, { version: post.version, title: post.title, body: post.body, slug: "harvest-week-story",
      excerpt: null, coverFileId: null, shareFileId: null, seoTitle: null, seoDescription: null, harvestPage: post.harvestPage });
    const publish = (extra: Record<string, unknown> = {}) => changeBlogPostState(db(), people.owner, people.tenant, id, { action: "publish", version: saved.version, ...extra });
    await expect(publish()).rejects.toMatchObject({ status: 409, details: { reason: "names_question" } });
    expect(await status(changeBlogPostState(db(), people.owner, people.tenant, id, { action: "schedule", version: saved.version, at: new Date(Date.now() + 86_400_000).toISOString() }))).toBe(409);
    expect((await publish({ namesChecked: true })).status).toBe("published");
  });
});
