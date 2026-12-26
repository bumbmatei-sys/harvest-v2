import { intakeClosed, markPublicIntake } from "./plan-intake";
import { latestBlogPosts, publicBioArticles } from "./blog";
import { publicEventArt } from "./public-event-cover";
import { publicMinistryEvents } from "./public-events";
import { eventsEnabled } from "./events";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { publicFileScanConfigured } from "./public-file-scan";
import { communityLiveEnabled } from "./community-live-mode";
import { publicCommunityPicture, publicCommunityPictureSrc } from "./community-pictures-public";
import { getPublicCommunity } from "./community-joining";
import { bookingHosts, shownHosts } from "../lib/booking-ui";
import { bookingOffer } from "./booking/public";
import { bookingKey, bookingScreensOpen } from "./booking/mode";
import { bookingOverview } from "./booking/team";
import type { PublicHost } from "../lib/booking";
import { pickedEvents } from "../lib/bio-events";
import { publicReportsEnabled } from "./public-reports-mode";
import { blogEnabled } from "./blog-mode";
import { articleKinds, blogLimits } from "../lib/blog";
import { givePageEnabled } from "./give-page-mode";
import { churchDirectoryListingEnabled } from "./church-directory";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { cache } from "react";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, bioClicks, bioMessages, bioPages, bioPageViews, ministryProfiles, catalogItems, communities, blogPosts } from "../db/schema";
import { message } from "../i18n/messages";
import { isBrandTheme } from "../lib/theme-registry";
import { bioDefinitionSchema, bioHandleSchema, bioLimits, bioNetworks, safeHttpsUrl, bioMessageSchema, emptyBioDefinition, fieldIssues, handleProblem, publishIssues, type BioStream, type BioPdf, pickedCatalog, pickedPdfs, shownTabs, suggestHandle,
  type BioCatalogCard, type BioDefinition, type BioView, type BioViewBlock, factBlock, blockShown, type BioArticle, shownGiving } from "../lib/link-in-bio";
import type { BioEventCard } from "../lib/link-in-bio";
import type { GivingPublicMethod } from "../lib/ways-to-give";
import { bioMessagesKey, linkInBioEnabled } from "./link-in-bio-mode";
import { syntheticCrmFormsKey } from "./crm-form-mode";
import { transitionFormIn } from "./crm-form-publication";
import { newsletterEnabled } from "./newsletter";
import { loadCrmForm } from "./crm-forms";
import { can } from "../lib/permissions";
import { AccessError } from "./permissions";
import { seesDraftCommunities } from "./draft-communities";
import { withTenant, withUser } from "./tenancy";
import { bioGivingMethods, managerGivingPreview } from "./ways-to-give";
import { waysToGiveEnabled } from "./ways-to-give-mode";
import { suppressSmall } from "../lib/connect-retention";
import { bioViewVisitor } from "./link-in-bio-visitor";
import { workerSettings } from "./worker-settings";
import { installSealedIdentifiers } from "./crm-identifiers";

export function requireLinkInBioEnabled() { if (!linkInBioEnabled()) throw new AccessError(404, message("Errors.thisViewIsNotAvailable")); }
const uuid = z.uuid();
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });
const code = (error: unknown): string | undefined => {
  if (!error || typeof error !== "object") return;
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("cause" in error) return code(error.cause);
};

export type BioOwnerView = {
  id: string; handle: string; visibility: "public" | "unlisted"; handleLocked: boolean; status: "draft" | "published"; version: number; draft: BioDefinition; photoFileId: string | null; coverFileId: string | null; publishedAt: string | null;
  /** The draft differs from what visitors see. */
  unpublishedChanges: boolean;
  /** "Message me" can be offered only where the synthetic message mode is on. */
  messagesAvailable: boolean;
  /** Clicks per block over the last 30 days (approximate: no people are counted). */
  clicks: Record<string, number>;
  /** Observed UTC days in the last 30 days. Small counts are withheld. */
  pageViews: { day: string; views: number | null }[];
  newMessages: number;
};

const sameDefinition = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function randomSuffix() { return randomBytes(3).toString("hex").slice(0, 4); }
async function freeHandle(tx: Transaction, tenantId: string, name: string) {
  const base = suggestHandle(name) || "ministry";
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = attempt === 0 ? base : `${base.slice(0, 25).replace(/-+$/, "")}-${randomSuffix()}`;
    if (handleProblem(candidate)) continue;
    const { rows: [row] } = await tx.execute<{ taken: boolean }>(sql`select public.bio_handle_taken(${candidate}, ${tenantId}::uuid) as taken`);
    if (!row.taken) return candidate;
  }
  throw new AccessError(409, message("Errors.linkInBioHandleTaken"));
}

async function project(tx: Transaction, row: typeof bioPages.$inferSelect): Promise<BioOwnerView> {
  const since = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  const counts = await tx.select({ block: bioClicks.blockId, clicks: sql<number>`sum(${bioClicks.clicks})::int` }).from(bioClicks)
    .where(and(eq(bioClicks.tenantId, row.tenantId), gte(bioClicks.day, since))).groupBy(bioClicks.blockId);
  const views = await tx.select({ day: bioPageViews.day, views: bioPageViews.views }).from(bioPageViews)
    .where(and(eq(bioPageViews.tenantId, row.tenantId), eq(bioPageViews.pageId, row.id), gte(bioPageViews.day, since)))
    .orderBy(bioPageViews.day);
  const [unread] = await tx.select({ n: sql<number>`count(*)::int` }).from(bioMessages).where(and(eq(bioMessages.tenantId, row.tenantId), eq(bioMessages.status, "new"), sql`${bioMessages.expiresAt} > now()`));
  // Older drafts lack the fields added since (tab names, layout, cover switch, photo position, icon style): the schema's defaults fill them in.
  const draft = bioDefinitionSchema.safeParse(row.draft);
  return { id: row.id, handle: row.handle, visibility: row.visibility, handleLocked: row.handleLocked, status: row.status, version: row.version, draft: draft.success ? draft.data : row.draft, photoFileId: row.photoFileId, coverFileId: row.coverFileId, publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    // An archived form is left out of what goes live; on its own that is not a change still to publish.
    unpublishedChanges: row.status === "published" && !sameDefinition(row.draft, row.published) && !sameDefinition(await withoutGoneForms(tx, row.tenantId, row.draft), row.published), messagesAvailable: bioMessagesKey() !== null,
    clicks: Object.fromEntries(counts.map((c) => [c.block, Number(c.clicks)])), pageViews: views.map(({ day, views }) => ({ day, views: suppressSmall(views) })), newMessages: Number(unread?.n ?? 0) };
}

type IdentityFacts = { name: string | null; bio: string | null; socials: BioDefinition["socials"]; logoFileId: string | null; coverFileId: string | null };
// What a header takes from Settings. The facts are the public ones only; the caller decides what "nothing stored" means.
const factText = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
/** The page's short text is one line: the same folding 0256 used when it first carried the description over. */
const factLine = (value: unknown) => factText(value)?.replace(/\s+/g, " ").slice(0, bioLimits.bio).trim() ?? null;
/** Settings keeps a label and an address; the page knows a fixed list of networks, so other labels are not inherited. */
const factSocials = (links: unknown): BioDefinition["socials"] => (Array.isArray(links) ? links as { label: string; url: string }[] : [])
  .flatMap((link) => {
    const network = bioNetworks.find((known) => known === link.label.toLowerCase()), url = safeHttpsUrl(link.url);
    return network && url ? [{ network, url }] : [];
  }).filter((social, at, all) => all.findIndex((other) => other.network === social.network) === at).slice(0, bioLimits.socials);
async function publicFacts(tx: Transaction, tenantId: string) {
  const { rows } = await tx.execute<{ field: string; value: unknown }>(sql`select field, value from ministry_profile_fields
    where tenant_id = ${tenantId} and visibility = 'public' and field in ('name','description','logo','cover','socialLinks')`);
  return new Map(rows.map((item) => [item.field, item.value]));
}

/** Whether Settings holds a public logo and cover: yes or no from a definer, because a Website collaborator may not read those rows. */
async function settingsPictures(tx: Transaction, tenantId: string) {
  const { rows: [row] } = await tx.execute<{ v: { logo: boolean; cover: boolean } }>(sql`select public.bio_settings_pictures(${tenantId}::uuid) as v`);
  return row.v;
}

export type MinistryIdentity = {
  handle: string; status: "draft" | "published"; visibility: "public" | "unlisted";
  name: string; bio: string; socials: BioDefinition["socials"]; logoFileId: string | null; coverFileId: string | null;
  /** Whether the page shows a picture, its own or the Settings one, also for someone who is not told which file that is. */
  hasLogo: boolean; hasCover: boolean;
  /** What Settings holds, and which of it this page replaces with its own. */
  settings: IdentityFacts & { hasLogo: boolean; hasCover: boolean }; overrides: { name: boolean; bio: boolean; socials: boolean; logo: boolean; cover: boolean };
};
/**
 * A ministry's identity as its page shows it. The facts live in Settings (the ministry profile); the link-in-bio header inherits name, short text,
 * logo, cover and links from them and may replace any of them for this page only. Only facts Settings marks public are inherited, so nothing hidden is shown.
 * `logoFileId` and `coverFileId` are the page's own file when `overrides` says so, else the Settings file.
 * A read that creates nothing; null while there is no page.
 */
export async function ministryIdentity(db: Database, user: string, workspace: string): Promise<MinistryIdentity | null> {
  requireLinkInBioEnabled();
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    const [row] = await tx.select().from(bioPages).where(eq(bioPages.tenantId, tenantId));
    if (!row) return null;
    const parsed = bioDefinitionSchema.safeParse(row.draft), header = parsed.success ? parsed.data : row.draft;
    const facts = await publicFacts(tx, tenantId), pictures = await settingsPictures(tx, tenantId);
    const settings: MinistryIdentity["settings"] = {
      hasLogo: pictures.logo, hasCover: pictures.cover,
      name: factText(facts.get("name")), bio: factLine(facts.get("description")), socials: factSocials(facts.get("socialLinks")),
      logoFileId: factText(facts.get("logo")), coverFileId: factText(facts.get("cover")),
    };
    // A value of the page's own is one a person set on purpose: empty, or the same as Settings, is inherited.
    const same = (list: BioDefinition["socials"]) => list.map((social) => `${social.network} ${social.url}`).sort().join("\n");
    const overrides = {
      name: header.name.trim() !== "" && header.name.trim() !== settings.name,
      bio: header.bio.trim() !== "" && header.bio.trim() !== settings.bio,
      socials: header.socials.length > 0 && same(header.socials) !== same(settings.socials),
      logo: row.photoFileId !== null, cover: row.coverFileId !== null,
    };
    return {
      handle: row.handle, status: row.status, visibility: row.visibility, settings, overrides,
      name: overrides.name ? header.name : settings.name ?? "", bio: overrides.bio ? header.bio : settings.bio ?? "",
      socials: overrides.socials ? header.socials : settings.socials,
      logoFileId: row.photoFileId ?? settings.logoFileId, coverFileId: row.coverFileId ?? settings.coverFileId,
      hasLogo: overrides.logo || pictures.logo, hasCover: overrides.cover || pictures.cover,
    };
  });
}

/** The ministry's public handle for Settings rows: a read that creates nothing (no page, no reserved handle, no audit entry). Null while there is no page. */
export async function peekBioHandle(db: Database, user: string, workspace: string): Promise<{ handle: string | null; photoFileId: string | null; coverFileId: string | null }> {
  requireLinkInBioEnabled();
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    const [row] = await tx.select({ handle: bioPages.handle, photoFileId: bioPages.photoFileId, coverFileId: bioPages.coverFileId }).from(bioPages).where(eq(bioPages.tenantId, tenantId));
    return { handle: row?.handle ?? null, photoFileId: row?.photoFileId ?? null, coverFileId: row?.coverFileId ?? null };
  });
}

/** The ministry's page, created empty the first time an owner or admin opens the editor (handle from the ministry name, never colliding). */
export async function getBioPage(db: Database, user: string, workspace: string): Promise<BioOwnerView> {
  requireLinkInBioEnabled();
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    const [existing] = await tx.select().from(bioPages).where(eq(bioPages.tenantId, tenantId));
    if (existing) return project(tx, existing);
    const { handle, draft } = await newPage(tx, tenantId);
    try {
      await tx.execute(sql`savepoint bio_create`);
      const [row] = await tx.insert(bioPages).values({ tenantId, handle, draft, createdBy: user }).returning();
      await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "bio.create", targetId: row.id });
      return project(tx, row);
    } catch (error) {
      if (code(error) === "23505") { await tx.execute(sql`rollback to savepoint bio_create`); const [raced] = await tx.select().from(bioPages).where(eq(bioPages.tenantId, tenantId)); if (raced) return project(tx, raced); throw new AccessError(409, message("Errors.linkInBioHandleTaken")); }
      throw error;
    }
  });
}

/** What a ministry's first page starts with. It stores no name while Settings has a public one to follow. */
async function newPage(tx: Transaction, tenantId: string) {
  const { rows: [ministry] } = await tx.execute<{ name: string }>(sql`select name from workspaces where tenant_id = ${tenantId}`);
  const name = ministry?.name ?? "";
  const followed = factText((await publicFacts(tx, tenantId)).get("name"));
  return { handle: await freeHandle(tx, tenantId, name), draft: emptyBioDefinition(followed ? "" : name) };
}

// Version 0 means "there is no page yet": the same save creates it, so a handle typed on a ministry without a page needs one request.
const saveInput = z.object({ version: z.number().int().min(0).max(2147483646), handle: bioHandleSchema.optional(), definition: bioDefinitionSchema.optional() }).strict()
  .refine((input) => input.version === 0 || input.definition !== undefined, { path: ["definition"] });

/** Everything a block points at must belong to this ministry: a community that exists, a sign-up form that is currently published. */
/**
 * A block added from the builder names its form, not only an address: the address is taken from the form (it may have been given one elsewhere), and a
 * form that is archived or no longer there is reported so that visitors are not shown it. Nothing about it stops saving or publishing the page.
 */
async function resolveForms(tx: Transaction, tenantId: string, definition: BioDefinition) {
  const gone: string[] = [], blocks: BioDefinition["blocks"] = [];
  for (const block of definition.blocks) {
    if ((block.type !== "form" && block.type !== "newsletter") || !block.formId) { blocks.push(block); continue; }
    const { rows: [form] } = await tx.execute<{ slug: string | null; archived: boolean }>(sql`select a.slug, f.archived_at is not null as archived from forms f
      left join crm_form_addresses a on a.tenant_id = f.tenant_id and a.form_id = f.id where f.tenant_id = ${tenantId} and f.id = ${block.formId}::uuid`);
    if (!form || form.archived) gone.push(block.id);
    blocks.push(form?.slug && form.slug !== block.slug ? { ...block, slug: form.slug } : block);
  }
  return { definition: { ...definition, blocks }, gone };
}

async function withoutGoneForms(tx: Transaction, tenantId: string, stored: unknown) {
  const draft = bioDefinitionSchema.safeParse(stored);
  if (!draft.success) return stored;
  const { gone } = await resolveForms(tx, tenantId, draft.data);
  const raw = stored as { blocks: { id: string }[] };
  return { ...raw, blocks: raw.blocks.filter((block) => !gone.includes(block.id)) };
}

async function checkReferences(tx: Transaction, tenantId: string, definition: BioDefinition) {
  const communityIds = definition.blocks.flatMap((block) => block.type === "community" ? [block.communityId] : []);
  if (communityIds.length) {
    const found = await tx.select({ id: communities.id }).from(communities).where(eq(communities.tenantId, tenantId));
    if (communityIds.some((id) => !found.some((row) => row.id === id))) throw new AccessError(400, message("Errors.linkInBioBlockUnavailable"));
  }
  // Products, courses and download products must be this ministry's own (read through row security as this manager).
  const itemIds = [...new Set(definition.blocks.flatMap((block) => block.type === "catalog" || block.type === "files" ? block.itemIds : []))];
  if (itemIds.length) {
    const found = await tx.select({ id: catalogItems.id, kind: catalogItems.kind }).from(catalogItems).where(and(eq(catalogItems.tenantId, tenantId), inArray(catalogItems.id, itemIds)));
    if (found.length !== itemIds.length) throw new AccessError(400, message("Errors.linkInBioBlockUnavailable"));
    const downloads = new Set(found.filter((row) => row.kind === "download").map((row) => row.id));
    if (definition.blocks.some((block) => block.type === "files" && block.itemIds.some((id) => !downloads.has(id)))) throw new AccessError(400, message("Errors.linkInBioBlockUnavailable"));
  }
  for (const block of definition.blocks) {
    if (block.type !== "newsletter" && block.type !== "form") continue;
    // Added from the builder: resolveForms already tied it to the form itself, whatever became of its address.
    if (block.formId) continue;
    const { rows } = await tx.execute(sql`select 1 from crm_form_addresses where tenant_id = ${tenantId} and slug = ${block.slug}`);
    if (!rows.length) throw new AccessError(400, message("Errors.linkInBioBlockUnavailable"));
  }
}

export async function saveBioDraft(db: Database, user: string, workspace: string, raw: unknown): Promise<BioOwnerView> {
  requireLinkInBioEnabled();
  const input = saveInput.parse(raw);
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    let [current] = await tx.select().from(bioPages).where(eq(bioPages.tenantId, tenantId)).for("update");
    if (!current && input.version === 0) {
      // Created here, then saved below like any other page, so a taken handle leaves no page behind (the transaction rolls back).
      const start = await newPage(tx, tenantId);
      [current] = await tx.insert(bioPages).values({ tenantId, ...start, createdBy: user }).onConflictDoNothing().returning();
      if (!current) throw stale();
      await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "bio.create", targetId: current.id });
    } else if (!current) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    else if (current.version !== input.version) throw stale();
    const definition = (await resolveForms(tx, tenantId, input.definition ?? bioDefinitionSchema.parse(current.draft))).definition;
    const handle = input.handle ?? current.handle;
    if (handle !== current.handle) {
      if (current.handleLocked || current.status === "published") throw new AccessError(409, message("Errors.linkInBioHandleLocked"));
      const { rows: [row] } = await tx.execute<{ taken: boolean }>(sql`select public.bio_handle_taken(${handle}, ${tenantId}::uuid) as taken`);
      if (row.taken) throw new AccessError(409, message("Errors.linkInBioHandleTaken"), { reason: "handle_taken" });
    }
    await checkReferences(tx, tenantId, definition);
    try {
      await tx.execute(sql`savepoint bio_save`);
      const [row] = await tx.update(bioPages).set({ handle, draft: definition, version: current.version + 1, updatedAt: new Date() }).where(and(eq(bioPages.tenantId, tenantId), eq(bioPages.version, current.version))).returning();
      if (!row) throw stale();
      await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "bio.save", targetId: row.id, metadata: { version: String(row.version) } });
      return project(tx, row);
    } catch (error) {
      if (code(error) === "23505") { await tx.execute(sql`rollback to savepoint bio_save`); throw new AccessError(409, message("Errors.linkInBioHandleTaken"), { reason: "handle_taken" }); }
      throw error;
    }
  });
}

/** Handle problems are checked on the client for instant feedback and again here: length, characters, reserved words, and whether another ministry has it. */
export async function checkBioHandle(db: Database, user: string, workspace: string, raw: string): Promise<{ available: boolean; problem: "length" | "characters" | "reserved" | "taken" | null }> {
  requireLinkInBioEnabled();
  const handle = raw.trim().toLowerCase();
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    const problem = handleProblem(handle);
    if (problem) return { available: false, problem };
    const { rows: [row] } = await tx.execute<{ taken: boolean }>(sql`select public.bio_handle_taken(${handle}, ${tenantId}::uuid) as taken`);
    return row.taken ? { available: false, problem: "taken" as const } : { available: true, problem: null };
  });
}

/** The address check before a ministry exists. `open` is false where the ministry page is switched off, and then no address is asked for. */
export async function checkNewMinistryHandle(db: Database, user: string, raw: string): Promise<{ open: boolean; available: boolean }> {
  if (!linkInBioEnabled()) return { open: false, available: false };
  const handle = raw.trim().toLowerCase();
  if (handleProblem(handle)) return { open: true, available: false };
  const { rows: [row] } = await withUser(db, user, (tx) => tx.execute<{ taken: boolean }>(sql`select public.bio_handle_taken(${handle}, null) as taken`));
  return { open: true, available: !row.taken };
}

const transitionInput = z.object({ action: z.enum(["publish", "unpublish"]), version: z.number().int().min(1).max(2147483646) }).strict();
/**
 * Forms on the page that were never published go live together with it, in the same transaction (both or neither). Where forms are switched off, or the
 * person may not publish forms, their blocks are left out of what goes live and wait for a later publish. Returns the blocks left out.
 */
async function publishPageForms(tx: Transaction, tenantId: string, role: string, definition: BioDefinition) {
  const left: string[] = [];
  for (const block of definition.blocks) {
    // A hidden block is not shown whatever happens to its form, so it goes into the live copy as it is and the page is not left "changed".
    if ((block.type !== "form" && block.type !== "newsletter") || !block.formId || !blockShown(definition, block)) continue;
    const { rows } = await tx.execute(sql`select 1 from crm_form_addresses where tenant_id = ${tenantId} and form_id = ${block.formId}::uuid`);
    if (rows.length) continue;
    if (!syntheticCrmFormsKey() || !can(role, "crm:forms_manage")) { left.push(block.id); continue; }
    const { form } = await loadCrmForm(tx, tenantId, block.formId);
    await transitionFormIn(tx, tenantId, block.formId, { action: "publish", slug: block.slug, revision: form.definition.revision });
  }
  return left;
}

export async function transitionBioPage(db: Database, user: string, workspace: string, raw: unknown): Promise<BioOwnerView> {
  requireLinkInBioEnabled();
  const input = transitionInput.parse(raw);
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId, role) => {
    const [current] = await tx.select().from(bioPages).where(eq(bioPages.tenantId, tenantId)).for("update");
    if (!current) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    let waiting: string[] = [];
    if (input.action === "publish") {
      if (current.version !== input.version) throw stale();
      const definition = bioDefinitionSchema.safeParse(current.draft);
      const facts = await publicFacts(tx, tenantId);
      // The page is published if what it will show is complete: its own name and picture, or the ones it follows from Settings.
      const missing = definition.success ? publishIssues({ ...definition.data, name: definition.data.name || factText(facts.get("name")) || "" },
        { hasPhoto: current.photoFileId !== null || (await settingsPictures(tx, tenantId)).logo }) : [];
      if (missing.includes("photo")) throw new AccessError(400, message("Errors.linkInBioPhotoMissing"));
      if (!definition.success || missing.length || Object.keys(fieldIssues(definition.data)).length) throw new AccessError(400, message("Errors.linkInBioNotReady"));
      const resolved = await resolveForms(tx, tenantId, definition.data);
      await checkReferences(tx, tenantId, resolved.definition);
      // An address the form was given since the last save is written into the draft before it is copied.
      if (JSON.stringify(resolved.definition) !== JSON.stringify(definition.data)) { await tx.update(bioPages).set({ draft: resolved.definition }).where(eq(bioPages.tenantId, tenantId)); current.draft = resolved.definition; }
      waiting = [...resolved.gone, ...await publishPageForms(tx, tenantId, role, { ...resolved.definition, blocks: resolved.definition.blocks.filter((block) => !resolved.gone.includes(block.id)) })];
    }
    // What goes live is a copy of the draft: blocks that wait are taken out for the copy and put back, in this same transaction.
    const full = current.draft as BioDefinition;
    if (waiting.length) await tx.update(bioPages).set({ draft: { ...full, blocks: full.blocks.filter((block) => !waiting.includes(block.id)) } }).where(eq(bioPages.tenantId, tenantId));
    const { rows: [row] } = await tx.execute<{ result: string }>(sql`select public.bio_transition(${tenantId}::uuid, ${input.action}, ${input.version}) as result`);
    if (waiting.length) await tx.update(bioPages).set({ draft: full }).where(eq(bioPages.tenantId, tenantId));
    if (row.result === "stale") throw stale();
    if (row.result === "invalid") throw new AccessError(400, message("Errors.linkInBioNotReady"));
    if (row.result === "not_found") throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    const published = input.action === "publish";
    await tx.insert(ministryProfiles).values({ tenantId, published }).onConflictDoUpdate({
      target: ministryProfiles.tenantId, set: { published, version: sql`${ministryProfiles.version} + 1` },
    });
    const [fresh] = await tx.select().from(bioPages).where(eq(bioPages.tenantId, tenantId));
    return project(tx, fresh);
  });
}

const visibilityInput = z.object({ visibility: z.enum(["public", "unlisted"]) }).strict();
/** Public, or Unlisted: the page still opens by its link, but search engines are told not to index it and no directory lists it (the database
 * opts the ministry out). Applies at once, to the published page too; Draft is the unpublished state. */
export async function setBioVisibility(db: Database, user: string, workspace: string, raw: unknown): Promise<BioOwnerView> {
  requireLinkInBioEnabled();
  const { visibility } = visibilityInput.parse(raw);
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    const [row] = await tx.update(bioPages).set({ visibility, updatedAt: new Date() }).where(eq(bioPages.tenantId, tenantId)).returning();
    if (!row) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "bio.visibility", targetId: row.id, metadata: { visibility } });
    return project(tx, row);
  });
}

// ---- Messages (owner side) ---------------------------------------------------------------------------------------------------------------------------------
export type BioMessageRow = { id: string; name: string; email: string; body: string; status: "new" | "handled"; createdAt: string; expiresAt: string; contactId: string; createdContact: boolean };

export async function listBioMessages(db: Database, user: string, workspace: string): Promise<{ messages: BioMessageRow[]; available: boolean }> {
  requireLinkInBioEnabled();
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    await tx.execute(sql`select public.bio_purge_expired(${tenantId}::uuid)`);
    const rows = await tx.select({ id: bioMessages.id, name: bioMessages.name, email: bioMessages.email, body: bioMessages.body, status: bioMessages.status, createdAt: bioMessages.createdAt,
      expiresAt: bioMessages.expiresAt, contactId: bioMessages.contactId, createdContact: bioMessages.createdContact }).from(bioMessages)
      .where(and(eq(bioMessages.tenantId, tenantId), sql`${bioMessages.expiresAt} > now()`)).orderBy(desc(bioMessages.createdAt), desc(bioMessages.id)).limit(200);
    return { available: bioMessagesKey() !== null, messages: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString() })) };
  });
}

const messageChange = z.object({ status: z.enum(["new", "handled"]) }).strict();
export async function updateBioMessage(db: Database, user: string, workspace: string, id: string, raw: unknown) {
  requireLinkInBioEnabled();
  const input = messageChange.parse(raw);
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    const rows = await tx.update(bioMessages).set({ status: input.status }).where(and(eq(bioMessages.tenantId, tenantId), eq(bioMessages.id, uuid.parse(id)))).returning({ id: bioMessages.id });
    if (!rows.length) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    return { id: rows[0].id, status: input.status };
  });
}
export async function deleteBioMessage(db: Database, user: string, workspace: string, id: string) {
  requireLinkInBioEnabled();
  return withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId) => {
    const rows = await tx.delete(bioMessages).where(and(eq(bioMessages.tenantId, tenantId), eq(bioMessages.id, uuid.parse(id)))).returning({ id: bioMessages.id });
    if (!rows.length) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "bio.message.delete", targetId: rows[0].id });
    return { id: rows[0].id };
  });
}

/** Public PDFs, names, sizes and page counts only, decided in the database: a visitor's marked ones by handle, a page manager's to choose from. */
async function pdfList(db: Pick<Database, "execute">, handle: string | null, tenant: string | null): Promise<BioPdf[]> {
  const { rows: [row] } = await db.execute<{ files: BioPdf[] }>(sql`select public.bio_public_pdfs(${handle}, ${tenant}::uuid) as files`);
  return row?.files ?? [];
}
/** Everything the page shows, for "See all"; empty when the page is not published. */
export async function publicBioPdfs(db: Database, handle: string, env: Record<string, string | undefined> = process.env) {
  return publicFileScanConfigured(env) && handleProblem(handle) === null ? pdfList(db, handle, null) : [];
}
/** One public PDF of a published page, with its storage key for the server's own stream; null otherwise. */
export async function publicBioPdfFile(db: Database, handle: string, id: string) {
  if (!publicFileScanConfigured() || handleProblem(handle) !== null || !z.uuid().safeParse(id).success) return null;
  const { rows: [row] } = await db.execute<{ file: { key: string; name: string; size: number } | null }>(sql`select public.bio_public_pdf_open(${handle}, ${id}::uuid) as file`);
  return row?.file ?? null;
}
/** The one livestream a page shows, decided in the database: a visitor's by handle, a page manager's by ministry. */
async function liveCard(db: Pick<Database, "execute">, handle: string | null, tenant: string | null): Promise<BioStream | null> {
  const { rows: [row] } = await db.execute<{ stream: BioStream | null }>(sql`select public.bio_public_live(${handle}, ${tenant}::uuid) as stream`);
  return row?.stream ?? null;
}
/** For the card's address: the published page's current stream, or null. */
export async function publicBioStream(db: Database, handle: string, env: Record<string, string | undefined> = process.env) {
  return communityLiveEnabled(env) && handleProblem(handle) === null ? liveCard(db, handle, null) : null;
}
async function communityCard(db: Database, slug: string) {
  const [picture, page] = await Promise.all([publicCommunityPicture(db, slug).catch(() => null), getPublicCommunity(db, slug).catch(() => null)]);
  return { picture: publicCommunityPictureSrc(slug, picture?.id), join: Boolean(page && (page.allowOpen || page.allowApply)) };
}
/** The course and product cards of a page (public columns only, decided in the database): a visitor's by handle, a page manager's by ministry. */
async function catalogCards(db: Pick<Database, "execute">, handle: string | null, tenant: string | null, ids: string[] | null): Promise<BioCatalogCard[]> {
  const list = ids?.length ? sql`array[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[]` : sql`null::uuid[]`;
  const { rows: [row] } = await db.execute<{ items: BioCatalogCard[] }>(sql`select public.bio_public_catalog(${handle}, ${tenant}::uuid, ${list}) as items`);
  return row?.items ?? [];
}
/** Everything listed, for the "See all" page; empty when the page is not published. */
export async function publicBioCourses(db: Database, handle: string, env: Record<string, string | undefined> = process.env) {
  if (!freeCatalogEnabled(env) || handleProblem(handle) !== null) return [];
  return (await catalogCards(db, handle, null, null)).filter((card) => card.listed);
}

/** What the owner may pick from: this ministry's communities and its currently published sign-up forms. */
const bioArticle = (post: { slug: string; title: string; excerpt: string; publishedAt: string; coverId: string | null; readingMinutes: number; writer?: string | null; photos?: number; report?: boolean }): BioArticle =>
  ({ slug: post.slug, title: post.title, excerpt: post.excerpt, publishedAt: post.publishedAt, coverId: post.coverId, minutes: post.readingMinutes, writer: post.writer ?? undefined, ...(post.photos ? { photos: post.photos } : {}), ...(post.report ? { report: true } : {}) });

export type BioChoices = { /** The meetings a booking block can show; absent where booking is not open. */ booking?: PublicHost[]; /** The ministry's newest published articles (at most twelve) and the address of its article pages. */ articles?: BioArticle[]; blog?: string | null; /** This person may write articles. */ canWriteArticles?: boolean; /** The listed events that are not over, soonest first. */ events?: BioEventCard[]; /** This person may make events. */ canCreateEvents?: boolean; /** The published courses and products a visitor could open, newest first. */ courses?: BioCatalogCard[]; /** This person may make courses. */ canCreateCourses?: boolean; /** The ministry's public PDFs, newest first. */ pdfs?: BioPdf[]; /** The public PDF block is offered: a malware check is set up. */ pdfsOn?: boolean; /** Livestreams are on; then the one a visitor would see. */ liveOn?: boolean; stream?: BioStream | null; communities: { id: string; name: string; status: string; slug?: string; tagline?: string | null; picture?: string | null; join?: boolean }[]; signups: { slug: string; title: string }[]; giving?: GivingPublicMethod[]; /** A published fundraiser has its own public page. */ givePage?: boolean; /** Visitors can follow ministries. */ follows?: boolean; /** Public pages show Report. */ reports?: boolean; /** This person may add ways to give. */ canAddGiving?: boolean;
  /** 0134: the ministry's products and courses (any state; only published, not hidden ones reach visitors) and its live hosted forms other than sign-ups. */
  catalog?: { id: string; kind: "course" | "download"; slug: string; title: string; summary: string; state: string; visibility: string }[]; forms?: { slug: string; title: string }[];
  /** Forms never published yet, which the builder can put on the page; whether this person may make forms, and whether a form can go live here. */
  draftForms?: { formId: string; title: string }[]; canCreateForms?: boolean; formsCanPublish?: boolean;
  /** Forms that were archived, whose blocks visitors are not shown. */ goneForms?: string[];
  /** The same for sign-up forms, with the lists a new one can fill. */
  draftSignups?: { formId: string; title: string }[]; lists?: { id: string; name: string }[]; canCreateSignups?: boolean };
export async function bioChoices(db: Database, user: string, workspace: string): Promise<BioChoices> {
  requireLinkInBioEnabled();
  const choices = await withTenant(db, user, uuid.parse(workspace), "bio:manage", async (tx, tenantId, role, access) => {
    const list = await tx.select({ id: communities.id, name: communities.name, status: communities.status, slug: communities.slug, tagline: communities.tagline }).from(communities).where(and(eq(communities.tenantId, tenantId), seesDraftCommunities(access) ? undefined : eq(communities.status, "published"))).orderBy(communities.name);
    const { rows } = await tx.execute<{ slug: string; title: string }>(sql`
      select a.slug, coalesce(nullif(p.definition->>'title', ''), f.name) as title from crm_form_addresses a
      join forms f on f.tenant_id = a.tenant_id and f.id = a.form_id and f.archived_at is null
      join crm_form_publications p on p.tenant_id = a.tenant_id and p.form_id = a.form_id and p.version_id = a.version_id
      where a.tenant_id = ${tenantId} and a.version_id is not null and p.definition->'newsletter' is not null order by a.slug limit 50`);
    // The preview shows the enabled methods a visitor would see, read through row security as this manager (none without Giving access).
    const giving = await managerGivingPreview(tx, tenantId);
    const catalog = await tx.select({ id: catalogItems.id, kind: catalogItems.kind, slug: catalogItems.slug, title: catalogItems.title, summary: catalogItems.summary, state: catalogItems.state, visibility: catalogItems.visibility })
      .from(catalogItems).where(and(eq(catalogItems.tenantId, tenantId), sql`${catalogItems.state} <> 'archived'`)).orderBy(catalogItems.title).limit(100);
    const { rows: forms } = await tx.execute<{ slug: string; title: string }>(sql`
      select a.slug, coalesce(nullif(p.definition->>'title', ''), f.name) as title from crm_form_addresses a
      join forms f on f.tenant_id = a.tenant_id and f.id = a.form_id and f.archived_at is null
      join crm_form_publications p on p.tenant_id = a.tenant_id and p.form_id = a.form_id and p.version_id = a.version_id
      where a.tenant_id = ${tenantId} and a.version_id is not null and p.definition->'newsletter' is null order by a.slug limit 50`);
    const { rows: draftForms } = await tx.execute<{ formId: string; title: string }>(sql`
      select f.id::text as "formId", coalesce(nullif(v.definition->>'title', ''), f.name) as title from forms f
      join lateral (select definition from form_versions where tenant_id = f.tenant_id and form_id = f.id and status = 'draft'
        and definition->>'kind' = 'crm-form-v1' order by version desc limit 1) v on v.definition->'newsletter' is null and v.definition->'ads' is null
      where f.tenant_id = ${tenantId} and f.archived_at is null and not exists (select 1 from crm_form_addresses a where a.tenant_id = f.tenant_id and a.form_id = f.id)
      order by f.created_at desc limit 50`);
    const { rows: draftSignups } = await tx.execute<{ formId: string; title: string }>(sql`
      select f.id::text as "formId", coalesce(nullif(v.definition->>'title', ''), f.name) as title from forms f
      join lateral (select definition from form_versions where tenant_id = f.tenant_id and form_id = f.id and status = 'draft'
        and definition->>'kind' = 'crm-form-v1' order by version desc limit 1) v on v.definition->'newsletter' is not null
      where f.tenant_id = ${tenantId} and f.archived_at is null and not exists (select 1 from crm_form_addresses a where a.tenant_id = f.tenant_id and a.form_id = f.id)
      order by f.created_at desc limit 50`);
    const { rows: archived } = await tx.execute<{ id: string }>(sql`select id::text as id from forms where tenant_id = ${tenantId} and archived_at is not null order by archived_at desc limit 200`);
    const goneForms = archived.map((form) => form.id);
    const canCreateSignups = newsletterEnabled() && can(role, "newsletter:manage");
    const lists = canCreateSignups ? (await tx.execute<{ id: string; name: string }>(sql`select id::text as id, name from newsletter_lists where tenant_id = ${tenantId} and archived_at is null order by created_at, id limit 100`)).rows : [];
    // As on the live page: a published fundraiser with its own public page brings the Give button.
    const givePage = givePageEnabled() && (await tx.execute(sql`select 1 from fundraising_pages f join fundraising_campaigns c on c.tenant_id = f.tenant_id and c.id = f.fundraising_id
      where f.tenant_id = ${tenantId} and c.status = 'published' limit 1`)).rows.length > 0;
    const [own] = await tx.select({ draft: bioPages.draft }).from(bioPages).where(eq(bioPages.tenantId, tenantId));
    const blocks = bioDefinitionSchema.safeParse(own?.draft).data?.blocks ?? [];
    const chosen = blocks.flatMap((block) => (block.type === "articles" ? block.slugs : []));
    const events = eventsEnabled() ? (await tx.execute<{ events: BioEventCard[] }>(sql`select public.bio_listed_events(${tenantId}::uuid) as events`)).rows[0].events : [];
    const courses = freeCatalogEnabled() ? await catalogCards(tx, null, tenantId, null) : [];
    const stream = communityLiveEnabled() ? await liveCard(tx, null, tenantId) : null;
    const pdfs = await pdfList(tx, null, tenantId);
    return { chosen, events, courses, pdfs, pdfsOn: publicFileScanConfigured(), stream, liveOn: communityLiveEnabled(), canCreateCourses: freeCatalogEnabled() && can(role, "catalog:manage"), canCreateEvents: eventsEnabled() && can(role, "communities:manage"), canWriteArticles: blogEnabled() && can(role, "blog:manage"), communities: list, signups: rows, giving, canAddGiving: waysToGiveEnabled() && can(role, "giving:manage"), givePage, follows: churchDirectoryListingEnabled(), reports: publicReportsEnabled(), catalog, forms, draftForms, canCreateForms: can(role, "crm:forms_manage"), formsCanPublish: syntheticCrmFormsKey() !== null, draftSignups, lists, canCreateSignups, goneForms };
  });
  // Read once that transaction has given its connection back: the published-only reader opens its own.
  const { chosen, ...rest } = choices, tenant = uuid.parse(workspace);
  const booking = bookingScreensOpen() ? await bookingOverview(db, user, tenant).then((found) => bookingHosts(found.kinds)).catch(() => undefined) : undefined;
  const published = await latestBlogPosts(db, tenant, { limit: blogLimits.latest });
  // A block that shows one kind needs its newest three, however many of the other kind came after them.
  for (const kind of articleKinds) for (const post of await latestBlogPosts(db, tenant, { limit: 3, kind })) if (!published.some((held) => held.slug === post.slug)) published.push(post);
  published.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  // A chosen article older than the newest twelve still shows its title and preview.
  const older = [...new Set(chosen)].filter((slug) => !published.some((post) => post.slug === slug));
  for (let from = 0; from < older.length; from += blogLimits.latest) published.push(...await latestBlogPosts(db, tenant, { slugs: older.slice(from, from + blogLimits.latest) }));
  const cards = await Promise.all(rest.communities.map(async (community) => ({ ...community, ...(community.status === "published" && community.slug ? await communityCard(db, community.slug) : {}) })));
  return { ...rest, booking, communities: cards, articles: published.map(bioArticle), blog: published[0]?.handle ?? null };
}

/** "Choose": every published article of the ministry whose title has these words, newest first, at most twelve. */
export async function searchBioArticles(db: Database, user: string, workspace: string, query: string): Promise<BioArticle[]> {
  requireLinkInBioEnabled();
  const needle = z.string().max(100).parse(query).trim(), tenant = uuid.parse(workspace);
  const found = await withTenant(db, user, tenant, "bio:manage", (tx, tenantId) => tx.select({ slug: blogPosts.slug }).from(blogPosts)
    .where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.status, "published"), needle ? sql`position(lower(${needle}) in lower(${blogPosts.title})) > 0` : undefined))
    .orderBy(desc(blogPosts.publishedAt)).limit(blogLimits.latest));
  if (found.length === 0) return [];
  return (await latestBlogPosts(db, tenant, { slugs: found.map((post) => post.slug) })).map(bioArticle);
}

// ---- Public side ---------------------------------------------------------------------------------------------------------------------------------------------
type PublicRow = { handle: string; ministryName: string; brandTheme: string | null; definition: unknown; hasPhoto: boolean; hasCover: boolean; communities: Record<string, { name: string; tagline: string | null; slug: string }>; signups: string[];
  /** 0134: published, not hidden products and courses of the ministry, and its live hosted form addresses. Absent before that migration. */
  catalog?: Record<string, Omit<BioCatalogCard, "id">>; forms?: string[];
  /** ready gallery pictures that a gallery block of the published copy lists. */
  gallery?: string[] };

/**
 * The published page as a visitor may see it, or null (missing, unpublished and unavailable are the same answer). Hidden blocks, blocks whose community was
 * unpublished or whose sign-up form was retired, and "Message me" where messages are not enabled never reach the visitor.
 */
export async function lookupPublicBio(db: Database, handle: string, env: Record<string, string | undefined> = process.env): Promise<BioView | null> {
  if (!linkInBioEnabled(env) || handleProblem(handle) !== null) return null;
  const { rows: [row] } = await db.execute<{ result: PublicRow | null }>(sql`select public.bio_public_page(${handle}) as result`);
  if (!row?.result) return null;
  const { rows: [facts] } = await db.execute<{ data: { logo: boolean; cover: boolean; fields: Record<string, unknown>; locations: unknown[] } | null }>(
    sql`select public.ministry_bio_facts(${handle}, null) as data`);
  const parsed = bioDefinitionSchema.safeParse(row.result.definition);
  if (!parsed.success) return null;
  const { definition } = { definition: parsed.data };
  const messages = bioMessagesKey(env) !== null;
  const paused = messages && definition.blocks.some((block) => block.type === "message" && !block.hidden) && await intakeClosed(db, "bio", handle, null, env);
  const giving = definition.blocks.some((block) => block.type === "giving" && !block.hidden) ? await bioGivingMethods(db, handle, env) : [];
  // Listed events that are not over, read now; a chosen one that ended or was taken off the page leaves by itself.
  const wantsEvents = definition.blocks.some((block) => block.type === "events" && !block.hidden);
  const listed: BioEventCard[] = wantsEvents ? (await publicMinistryEvents(db, handle, env)).map(({ slug, title, startsAt, timeZone, online, location, repeats }) => ({ slug, title, startsAt, timeZone, online, location, repeats })) : [];
  // A chosen date of a repeating event that is over, cancelled or not its next one stands for the series' next date.
  const unlisted = new Set(definition.blocks.flatMap((block) => (block.type === "events" && !block.hidden && block.mode === "chosen" ? block.slugs : [])).filter((slug) => !listed.some((event) => event.slug === slug)));
  if (unlisted.size) {
    const { rows: [row] } = await db.execute<{ next: Record<string, string> }>(sql`select public.bio_public_event_follow(${handle}, array[${sql.join([...unlisted].map((slug) => sql`${slug}`), sql`, `)}]::text[]) as next`);
    for (const [slug, next] of Object.entries(row?.next ?? {})) {
      const event = listed.find((item) => item.slug === next);
      if (event) (event.was ??= []).push(slug);
    }
  }
  for (const event of new Set(definition.blocks.flatMap((block) => (block.type === "events" && !block.hidden ? pickedEvents(block, listed) : [])))) {
    event.cover = (await publicEventArt(db, handle, event.slug).catch(() => null))?.hasCover ?? false;
  }
  // Booking: only the meetings on offer right now; nothing where visitors cannot book.
  const offered: PublicHost[] = definition.blocks.some((block) => block.type === "booking" && !block.hidden) && bookingKey(env)
    ? await bookingOffer(db, handle).then((found) => found.hosts).catch(() => []) : [];
  // A community card carries what its own public page shows a signed-out visitor: the picture, and Join only where one can ask.
  const communityFacts = new Map(await Promise.all(definition.blocks.flatMap((block) => {
    const card = block.type === "community" && !block.hidden ? row.result!.communities[block.communityId] : undefined;
    return card ? [communityCard(db, card.slug).then((found) => [card.slug, found] as const)] : [];
  })));
  // The newer courses blocks read their cards now; an item that is unpublished or closed to visitors leaves by itself.
  const courseIds = definition.blocks.flatMap((block) => (block.type === "catalog" && block.mode && !block.hidden ? [block] : []));
  const courses = courseIds.length && freeCatalogEnabled(env) ? await catalogCards(db, handle, null, courseIds.flatMap((block) => block.itemIds)) : [];
  const stream = definition.blocks.some((block) => block.type === "stream" && !block.hidden) && communityLiveEnabled(env) ? await liveCard(db, handle, null) : null;
  const pdfBlocks = definition.blocks.flatMap((block) => (block.type === "pdfs" && !block.hidden ? [block] : []));
  const pdfs = pdfBlocks.length && publicFileScanConfigured(env) ? await pdfList(db, handle, null) : [];
  // Only published articles, read now: a new one follows "latest" and an unpublished or deleted one is gone without publishing the page again.
  const articles = new Map(await Promise.all(definition.blocks.flatMap((block) => block.type === "articles" && !block.hidden
    ? [publicBioArticles(db, handle, block.mode === "chosen" ? block.slugs : null, block.show).then((found) => [block.id, found] as const)] : [])));
  const project = (block: BioDefinition["blocks"][number]): BioViewBlock[] => {
    if (block.hidden) return [];
    switch (block.type) {
      case "link": return [{ type: "link", id: block.id, label: block.label, url: block.url, icon: block.icon }];
      case "event": return [{ type: "event", id: block.id, title: block.title, when: block.when, url: block.url }];
      case "community": { const card = row.result!.communities[block.communityId]; return card ? [{ type: "community", id: block.id, name: card.name, tagline: card.tagline, slug: card.slug, ...communityFacts.get(card.slug) }] : []; }
      case "newsletter": return row.result!.signups.includes(block.slug) ? [{ type: "newsletter", id: block.id, slug: block.slug }] : [];
      case "message": return messages ? [{ type: "message", id: block.id, title: block.title, ...(paused ? { paused } : {}) }] : [];
      case "giving": { const methods = shownGiving(giving, block.off); return methods.length ? [{ type: "giving", id: block.id, title: block.title, look: block.look, methods }] : []; }
      case "catalog": case "files": {
        if (block.type === "catalog" && block.mode) {
          const picked = pickedCatalog(block, courses);
          return picked.items.length ? [{ type: block.type, id: block.id, title: block.title, ...picked }] : [];
        }
        // A file row is a download product; a course is never listed under PDFs and ebooks.
        const items = block.itemIds.flatMap((id) => { const card = row.result!.catalog?.[id]; return card && (block.type === "catalog" || card.kind === "download") ? [{ id, ...card }] : []; });
        return items.length ? [{ type: block.type, id: block.id, title: block.title, items }] : [];
      }
      case "form": return row.result!.forms?.includes(block.slug) ? [{ type: "form", id: block.id, title: block.title, slug: block.slug }] : [];
      case "video": return [{ type: "video", id: block.id, title: block.title, video: { provider: block.provider, id: block.videoId } }];
      case "contact": return [{ type: "contact", id: block.id, email: block.email, phone: block.phone, whatsapp: block.whatsapp }];
      case "location": return [{ type: "location", id: block.id, label: block.label, address: block.address }];
      case "pdfs": { const picked = pickedPdfs(block, pdfs); return picked.files.length ? [{ type: "pdfs", id: block.id, title: block.title, ...picked }] : []; }
      case "stream": return stream ? [{ type: "stream", id: block.id, title: block.title, stream }] : [];
      case "live": return block.on ? [{ type: "live", id: block.id, title: block.title, url: block.url }] : [];
      case "testimonials": return [{ type: "testimonials", id: block.id, items: block.items }];
      case "about": case "services": case "locations": case "contacts":
        return factBlock(block, { ...facts.data?.fields, denomination: facts.data?.fields.tradition, locations: facts.data?.locations, socials: factSocials(facts.data?.fields.socialLinks) });
      case "gallery": { const ready = block.fileIds.filter((id) => row.result!.gallery?.includes(id)); return ready.length ? [{ type: "gallery", id: block.id, title: block.title, fileIds: ready }] : []; }
      case "share": return [{ type: "share", id: block.id, title: block.title }];
      case "text": return block.body.trim() ? [{ type: "text", id: block.id, title: block.title, body: block.body }] : [];
      case "countdown": return [{ type: "countdown", id: block.id, title: block.title, at: block.at, url: block.url }];
      case "booking": {
        const hosts = shownHosts(offered, block.kinds);
        return hosts.length ? [{ type: "booking", id: block.id, title: block.title, look: block.look ?? "list", hosts }] : [];
      }
      case "events": {
        const shown = pickedEvents(block, listed);
        return shown.length ? [{ type: "events", id: block.id, title: block.title, seeAll: block.seeAll && listed.length > shown.length, events: shown }] : [];
      }
      case "articles": {
        const found = articles.get(block.id);
        return found ? [{ type: "articles", id: block.id, title: block.title, blog: found.handle, seeAll: block.seeAll && found.total > found.posts.length, posts: found.posts.map(bioArticle) }] : [];
      }
    }
  };
  // A hidden tab, and a tab with nothing to show, never reach the visitor.
  const tabs = shownTabs(definition, definition.blocks).map((t) => ({ ...t, blocks: t.blocks.flatMap(project) })).filter((t) => t.blocks.length > 0);
  // Name, links and short text follow Settings while the page stores nothing of its own; read live, so a rename or a hidden fact shows at once.
  const { tradition, name: factName, socialLinks, ...fields } = facts.data?.fields ?? {};
  return { details: { ...fields, denomination: tradition, locations: facts.data?.locations ?? [] }, handle: row.result.handle, ministryName: row.result.ministryName, name: definition.name || factText(factName) || `@${row.result.handle}`,
    bio: definition.bio || (definition.subtitle ? "" : factLine(fields.description) ?? ""), tabs, layout: definition.layout, showCover: definition.cover,
    photoAlign: definition.photoAlign, iconStyle: definition.iconStyle, reports: publicReportsEnabled(env), hasPhoto: row.result.hasPhoto || !!facts.data?.logo, hasCover: definition.cover && (row.result.hasCover || !!facts.data?.cover),
    scheme: definition.scheme, buttons: definition.buttons, brandTheme: isBrandTheme(row.result.brandTheme) ? row.result.brandTheme : null, socials: definition.socials.length ? definition.socials : factSocials(socialLinks) };
}

/**
 * Public document loader. The page and its metadata share a request cache, so both calls register at most one view.
 * QR, images, message proofs and other non-document reads use the lookup directly.
 */
export const getPublicBio = cache(async (db: Database, handle: string, env: Record<string, string | undefined> = process.env) => {
  const view = await lookupPublicBio(db, handle, env);
  if (!view || workerSettings.getStore()) return view;
  let requestHeaders: Headers;
  try {
    requestHeaders = await headers();
  } catch {
    // Server callers outside a Next request only resolve the public projection.
    return view;
  }
  const visitor = bioViewVisitor(requestHeaders, env);
  if (visitor) after(async () => {
    try {
      await recordBioView(db, handle, visitor, env);
    } catch {
      console.error("bio_page_view_record_failed");
    }
  });
  return view;
});

export async function recordBioView(
  db: Database, handle: string, visitor: string, env: Record<string, string | undefined> = process.env,
): Promise<ClickOutcome> {
  if (!linkInBioEnabled(env)) return "not_found";
  const { rows: [row] } = await db.execute<{ result: ClickOutcome }>(sql`select public.bio_record_view(${handle}, ${visitor}) as result`);
  return row.result;
}

export type ClickOutcome = "ok" | "not_found" | "limited";
export async function recordBioClick(db: Database, handle: string, block: string, visitor: string): Promise<ClickOutcome> {
  if (!linkInBioEnabled()) return "not_found";
  const { rows: [row] } = await db.execute<{ result: ClickOutcome }>(sql`select public.bio_record_click(${handle}, ${block}, ${visitor}) as result`);
  return row.result;
}

/** One gallery picture of a published page (bio_public_gallery checks that a shown gallery block lists it), or null. */
export async function publicBioGalleryPhoto(db: Database, handle: string, file: string): Promise<{ key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" } | null> {
  if (!linkInBioEnabled() || handleProblem(handle) !== null || !uuid.safeParse(file).success) return null;
  const { rows: [row] } = await db.execute<{ result: { key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" } | null }>(sql`select public.bio_public_gallery(${handle}, ${file}::uuid) as result`);
  return row?.result ?? null;
}

export async function publicBioPhoto(db: Database, handle: string, kind: "photo" | "cover" = "photo"): Promise<{ key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" } | null> {
  if (!linkInBioEnabled() || handleProblem(handle) !== null) return null;
  const { rows: [row] } = await db.execute<{ result: { key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" } | null }>(sql`select coalesce(public.bio_public_photo(${handle}, ${kind}), public.ministry_bio_facts(${handle}, ${kind === "photo" ? "logo" : "cover"})) as result`);
  return row?.result ?? null;
}

// ---- "Message me" ------------------------------------------------------------------------------------------------------------------------------------------
const PROOF_LIFETIME_MS = 600_000;
const MINIMUM_FILL_TIME_MS = 1_000;
const sign = (key: Buffer, handle: string, payload: string) => createHmac("sha256", key).update(`bio-message-proof:${handle}:${payload}`).digest();

/** A ten-minute proof the form carries back: an HMAC over a random nonce and the issue time. Nothing about the visitor is in it. */
export function issueBioProof(handle: string, key: Buffer, now = Date.now()) {
  const payload = `${randomUUID()}.${now}`;
  return `${payload}.${sign(key, handle, payload).toString("base64url")}`;
}
function readProof(proof: string, handle: string, key: Buffer, now: number) {
  const [receipt, issued, signature, ...extra] = proof.split(".");
  if (extra.length || !uuid.safeParse(receipt).success || !/^\d{13}$/.test(issued ?? "") || !/^[A-Za-z0-9_-]{43}$/.test(signature ?? "")) return null;
  if (!timingSafeEqual(sign(key, handle, `${receipt}.${issued}`), Buffer.from(signature, "base64url"))) return null;
  const age = now - Number(issued);
  if (age < 0 || age >= PROOF_LIFETIME_MS) return null;
  return { receipt, age, expiresAt: new Date(Number(issued) + PROOF_LIFETIME_MS).toISOString() };
}

export type MessageOutcome = "ok" | "invalid" | "spam" | "not_found" | "conflict" | "limited";
/**
 * Stores one message and creates or reuses the CRM person by email (database function; synthetic addresses only). Never sends anything: no copy to the visitor,
 * no notice to the owner. The honeypot and a one-second minimum fill time reject bots; the database rate limits and single-use receipt do the rest.
 */
export async function submitBioMessage(db: Database, handle: string, raw: unknown, key: Buffer, visitor: string, now = Date.now()): Promise<MessageOutcome> {
  const parsed = bioMessageSchema.safeParse(raw);
  if (!parsed.success) return "invalid";
  const input = parsed.data;
  const proof = readProof(input.proof, handle, key, now);
  if (!proof) return "invalid";
  if (input.website || proof.age < MINIMUM_FILL_TIME_MS) return "spam";
  const requestHash = createHmac("sha256", key).update(JSON.stringify(["bio-message", proof.receipt, input.name, input.email.toLowerCase(), input.message])).digest("hex");
  // A new person's address is stored only as the envelope sealed here; matching runs on fingerprints.
  return db.transaction(async tx => {
    await markPublicIntake(tx);
    await installSealedIdentifiers(tx, { email: input.email });
    const { rows: [row] } = await tx.execute<{ result: MessageOutcome }>(sql`
      select public.bio_submit_message(${handle}, ${proof.receipt}::uuid, ${proof.expiresAt}::timestamptz, ${input.name}, ${input.email}, ${input.message}, ${requestHash}, ${visitor}) as result`);
    return row.result;
  });
}
