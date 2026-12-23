import { isDeepStrictEqual } from "node:util";
import { requireFeature } from "./plans";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { files, ministryLocations, ministryProfileFields, ministryProfiles } from "../db/schema";
import { message } from "../i18n/messages";
import { coverMimes } from "../lib/forum";
import { ministryDetailsInput, denominations, ministryMapsLink, profileImageField, saveMinistryProfileInput } from "../lib/ministry-profile";
import { audit, changedFields } from "./audit";
import { can, AccessError } from "./permissions";
import type { ImageMime, StorageAdapter } from "./storage/adapter";
import { withTenant } from "./tenancy";
import { appOriginIfConfigured } from "../lib/site-address";

type Image = { key: string; name: string; mime: ImageMime };
type ImageField = z.infer<typeof profileImageField>;
type Location = Omit<typeof ministryLocations.$inferSelect, "tenantId" | "createdAt">;
type Profile = { fields: Record<string, unknown>; locations: Location[] };
type PublicLocation = Omit<Location, "visibility" | "latitude" | "longitude" | "pinCheck">;
type PublicProjection = {
  fields: Record<string, unknown>;
  locations: Array<{ id: string; name: string; address1: string; address2: string | null; city: string; region: string | null;
    postal_code: string | null; country: string; service_times: string[]; services: { day: number; time: string; name: string }[]; is_primary: boolean }>;
};
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const conflict = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
const staff = (role: string) => can(role, "bio:manage");

async function inMinistry<T>(db: Database, user: string, tenant: string, run: (tx: Transaction, id: string, role: string) => Promise<T>) {
  try {
    return await withTenant(db, user, z.uuid().parse(tenant), "workspace:read", (tx, id, _effectiveRole, role) => {
      if (!staff(role) && role !== "member") throw missing();
      return run(tx, id, role);
    });
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw missing();
    throw error;
  }
}

async function chosenImage(tx: Transaction, tenant: string, id: string): Promise<Image | undefined> {
  const [row] = await tx.select({ key: files.key, name: files.name, mime: files.mime }).from(files).where(and(
    eq(files.tenantId, tenant), eq(files.id, id), eq(files.status, "ready"), eq(files.visibility, "private"),
    eq(files.socialUpload, false), inArray(files.mime, [...coverMimes]),
  ));
  return row ? { ...row, mime: row.mime as ImageMime } : undefined;
}

function imageHref(tenant: string, field: string, isPublic: boolean) {
  const scope = isPublic ? "public/ministries" : "workspaces";
  const path = `/api/${scope}/${encodeURIComponent(tenant)}/profile/images/${encodeURIComponent(field)}`;
  const base = appOriginIfConfigured();
  return base ? new URL(path, base).href : path;
}

function presented<T extends PublicLocation>(tenant: string, data: { fields: Profile["fields"]; locations: T[] }, isPublic: boolean) {
  const fields = { ...data.fields };
  for (const field of profileImageField.options) if (fields[field]) fields[field] = imageHref(tenant, field, isPublic);
  return { fields, locations: data.locations.map(location => ({ ...location, mapsHref: ministryMapsLink(location) })) };
}

async function publicProjection<T>(db: Database, tenant: string, field: ImageField | null = null) {
  const { rows: [row] } = await db.execute<{ data: T | null }>(sql`
    select public.ministry_public_profile(${z.uuid().parse(tenant)}::uuid, ${field}::text) as data`);
  if (!row?.data) throw missing();
  return row.data;
}

export async function publicMinistryProfile(db: Database, tenant: string) {
  const data = await publicProjection<PublicProjection>(db, tenant);
  const locations = data.locations.map(({ postal_code, service_times, is_primary, ...location }) => ({
    ...location, postalCode: postal_code, serviceTimes: service_times, primary: is_primary,
  }));
  return presented(tenant, { fields: data.fields, locations }, true);
}

function normalizeDetails({ version, details }: z.infer<typeof ministryDetailsInput>, role: string) {
  const { locations, email, phone, denomination, ...facts } = details;
  if (role !== "owner" && (email !== undefined || phone !== undefined)) throw missing();
  const contact = (item: typeof email) => item && ({ value: item.value, visibility: item.showOnPublicPage ? "public" : "staff" });
  const fields = Object.fromEntries(Object.entries({ ...facts, tradition: denomination }).map(([key, value]) =>
    [key, value == null ? value : { value, visibility: "public" }]));
  return saveMinistryProfileInput.parse({ version, fields: { ...fields, email: contact(email), phone: contact(phone) },
    locations: locations?.map(row => ({ ...row, visibility: "public" })) });
}

export function readMinistryDetails(db: Database, user: string, tenant: string) {
  return inMinistry(db, user, tenant, async (tx, id, role) => {
    if (!staff(role)) throw missing();
    const [profile] = await tx.select().from(ministryProfiles).where(eq(ministryProfiles.tenantId, id));
    const details: Record<string, unknown> = {};
    // The JSONB mapper can parse numeric phone strings a second time. Keep the driver's decoded value.
    const rows = await tx.select({ field: ministryProfileFields.field, visibility: ministryProfileFields.visibility,
      value: sql<unknown>`${ministryProfileFields.value}` }).from(ministryProfileFields).where(eq(ministryProfileFields.tenantId, id));
    // Which of the facts returned here are not on the public page, so the page editor can say so.
    const hidden: string[] = [], publicContacts: { email?: unknown; phone?: unknown } = {};
    for (const { field, value, visibility } of rows) {
      if (role !== "owner" && visibility !== "public") continue;
      // Anyone but the owner may not edit the contacts, but the public ones are on the page, so the preview shows them.
      if (role !== "owner" && (field === "email" || field === "phone")) publicContacts[field] = value;
      if (visibility !== "public" && field !== "email" && field !== "phone") hidden.push(field);
      if (field === "email" || field === "phone") {
        if (role === "owner") details[field] = { value, showOnPublicPage: visibility === "public" };
      } else if (field === "tradition") details.denomination = denominations.find(item => item === value) ?? "Other";
      else if (["description", "website", "serviceTimes"].includes(field)) details[field] = value;
    }
    const places = (await profileLocations(tx, id)).filter(row => role === "owner" || row.visibility === "public");
    hidden.push(...places.filter(row => row.visibility !== "public").map(row => `location:${row.id}`));
    details.locations = places
      .map(({ id, name, address1, address2, city, region, postalCode, country, serviceTimes, services, primary, latitude, longitude }) =>
        ({ id, name, address1, address2, city, region, postalCode, country, serviceTimes, services, primary, latitude, longitude }));
    return { version: profile?.version ?? 0, published: profile?.published ?? false, details, hidden, publicContacts, canEditContacts: role === "owner" };
  });
}

const publicContact = (contact: unknown) => { const item = contact as { value?: string; showOnPublicPage?: boolean } | undefined; return item?.showOnPublicPage ? item.value : undefined; };
/** What the editor's preview may show: the public facts, except that a published page whose ministry profile is unpublished shows none. */
export function previewFacts(read: { details: Record<string, unknown>; hidden: string[]; published: boolean; publicContacts?: { email?: unknown; phone?: unknown } }, pageStatus: "draft" | "published") {
  return pageStatus === "published" && !read.published ? null : publicFacts(read);
}
/** The part of a details read that is on the public page. */
export function publicFacts({ details, hidden, publicContacts }: { details: Record<string, unknown>; hidden: string[]; publicContacts?: { email?: unknown; phone?: unknown } }) {
  const shown = (field: string, value: unknown) => hidden.includes(field) ? undefined : value;
  const places = (details.locations ?? []) as { id: string; name: string; serviceTimes: string[] }[];
  return { description: shown("description", details.description), denomination: shown("tradition", details.denomination), serviceTimes: shown("serviceTimes", details.serviceTimes),
    locations: places.filter((place) => !hidden.includes(`location:${place.id}`)).map((place) => {
      const shownPlace: Record<string, unknown> = { ...place };
      // The public page carries no id and no map pin, so the preview has none either.
      for (const key of ["id", "latitude", "longitude"]) delete shownPlace[key];
      return shownPlace;
    }),
    website: shown("website", details.website), email: publicContact(details.email) ?? publicContacts?.email, phone: publicContact(details.phone) ?? publicContacts?.phone };
}

/** Only the ministry's logo address (for the phone header's mark), read as this member; null when there is none or they may not read the profile. */
export function ministryLogo(db: Database, user: string, tenant: string) {
  return inMinistry(db, user, tenant, async (tx, id) => {
    const [row] = await tx.select({ value: ministryProfileFields.value }).from(ministryProfileFields).where(and(eq(ministryProfileFields.tenantId, id), eq(ministryProfileFields.field, "logo")));
    return row?.value ? imageHref(id, "logo", false) : null;
  }).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
}

export function readMinistryProfile(db: Database, user: string, tenant: string) {
  return inMinistry(db, user, tenant, async (tx, id, role) => {
    const [profile] = await tx.select().from(ministryProfiles).where(eq(ministryProfiles.tenantId, id));
    if (!profile) {
      if (!staff(role)) throw missing();
      return { version: 0, published: false, fields: {}, locations: [], settings: {} };
    }
    const rows = await tx.select().from(ministryProfileFields).where(eq(ministryProfileFields.tenantId, id));
    const rawLocations = await tx.select().from(ministryLocations).where(eq(ministryLocations.tenantId, id))
      .orderBy(desc(ministryLocations.primary), asc(ministryLocations.name), asc(ministryLocations.id));
    const fields = Object.fromEntries(rows.map(({ field, value }) => [field, value]));
    const locations = rawLocations.map(({ id, name, address1, address2, city, region, postalCode, country, serviceTimes, services, primary, visibility, latitude, longitude, pinCheck }) => ({
      id, name, address1, address2, city, region, postalCode, country, serviceTimes, services, primary,
      ...(staff(role) ? { visibility, latitude, longitude, pinCheck } : {}),
    }));
    const result = presented(id, { fields, locations }, false);
    if (!staff(role)) return result;
    return { ...result, version: profile.version, published: profile.published,
      settings: Object.fromEntries(rows.map(({ field, visibility, value }) => [field, { value, visibility }])) };
  });
}

function profileLocations(tx: Transaction, id: string) {
  return tx.select().from(ministryLocations).where(eq(ministryLocations.tenantId, id));
}

function locationChanges(before: Awaited<ReturnType<typeof profileLocations>>, after: Awaited<ReturnType<typeof profileLocations>>) {
  const editable = new Set<string>(["name", "address1", "address2", "city", "region", "postalCode", "country", "serviceTimes", "services", "primary", "visibility", "latitude", "longitude", "pinCheck"]);
  const changes: { id: string; action: "add" | "edit" | "remove"; fields?: string[] }[] = [];
  const byId = new Map(before.map(row => [row.id, row]));
  for (const row of after) {
    const previous = byId.get(row.id);
    if (!previous) {
      changes.push({ id: row.id, action: "add" });
      continue;
    }
    byId.delete(row.id);
    const fields = changedFields(row, previous).filter(field => editable.has(field));
    if (fields.length) changes.push({ id: row.id, action: "edit", fields });
  }
  for (const id of byId.keys()) changes.push({ id, action: "remove" });
  return changes;
}

export function saveMinistryProfile(db: Database, user: string, tenant: string, raw: unknown) {
  return inMinistry(db, user, tenant, async (tx, id, role) => {
    if (!staff(role)) throw missing();
    const details = raw && typeof raw === "object" && "details" in raw ? ministryDetailsInput.parse(raw) : null;
    if (!details && role !== "owner" && role !== "admin") throw missing();
    const input = details ? normalizeDetails(details, role) : saveMinistryProfileInput.parse(raw);
    const [created] = await tx.insert(ministryProfiles).values({ tenantId: id }).onConflictDoNothing().returning();
    const [current] = await tx.select().from(ministryProfiles).where(eq(ministryProfiles.tenantId, id)).for("update");
    if (input.version !== (created ? 0 : current.version)) throw conflict();
    const fields: string[] = [];
    const beforeLocations = input.locations ? await profileLocations(tx, id) : [];
    if (details && role !== "owner" && input.locations && beforeLocations.some(row => row.visibility !== "public")) throw missing();
    for (const [field, setting] of Object.entries(input.fields ?? {})) {
      if (setting === undefined) continue;
      if (role !== "owner" && ["email", "phone"].includes(field)) throw missing();
      const key = and(eq(ministryProfileFields.tenantId, id), eq(ministryProfileFields.field, field));
      if (details && role !== "owner") {
        const [old] = await tx.select().from(ministryProfileFields).where(key);
        if (old && old.visibility !== "public") throw missing();
      }
      if (setting === null) {
        const removed = await tx.delete(ministryProfileFields).where(key).returning({ field: ministryProfileFields.field });
        if (removed.length) fields.push(field);
        continue;
      }
      if (profileImageField.safeParse(field).success && (typeof setting.value !== "string" || !await chosenImage(tx, id, setting.value))) throw missing();

      const [previous] = await tx.select().from(ministryProfileFields).where(key);
      if (changedFields(setting, previous).length) fields.push(field);
      await tx.insert(ministryProfileFields).values({ tenantId: id, field, ...setting })
        .onConflictDoUpdate({ target: [ministryProfileFields.tenantId, ministryProfileFields.field], set: setting });
    }
    if (input.locations) {
      const scope = eq(ministryLocations.tenantId, id);
      const existing = await tx.select().from(ministryLocations).where(scope);
      const byId = new Map(existing.map(row => [row.id, row]));
      const submittedIds = new Set(input.locations.flatMap(row => row.id ?? []));
      // Adding a location that leaves more than one is multi-campus. Saving existing locations is never refused by the plan.
      if (input.locations.some(row => !row.id) && input.locations.length > 1) await requireFeature(tx, id, "multiCampus");
      if ([...submittedIds].some(locationId => !byId.has(locationId))) throw missing();

      const removedIds = existing.filter(row => !submittedIds.has(row.id)).map(row => row.id);
      if (removedIds.length) await tx.delete(ministryLocations).where(and(scope, inArray(ministryLocations.id, removedIds)));

      for (const row of input.locations) delete row.pinCheck;
      // A pin says where people should go, so only the owner places, moves or confirms one (the database holds the same rule).
      if (role !== "owner") for (const row of input.locations) {
        const previous = row.id ? byId.get(row.id) : undefined;
        if (row.confirmPin || (row.latitude != null && (row.latitude !== previous?.latitude || row.longitude !== previous?.longitude))) throw missing();
      }

      // The unique primary index is immediate. Demote the old primary before any promotion or insert.
      const ordered = [...input.locations].sort((a, b) => Number(a.primary) - Number(b.primary));
      for (const { id: locationId, confirmPin, ...values } of ordered) {
        if (!locationId) {
          await tx.insert(ministryLocations).values({ ...values, tenantId: id });
          continue;
        }
        const previous = byId.get(locationId)!;
        const fields = Object.keys(values) as (keyof typeof values)[];
        if (fields.some(field => !isDeepStrictEqual(values[field], previous[field]))) {
          await tx.update(ministryLocations).set(values).where(and(scope, eq(ministryLocations.id, locationId)));
        }
        // After the address is written, so the database has already marked the pin for checking.
        if (confirmPin) await tx.update(ministryLocations).set({ pinCheck: false }).where(and(scope, eq(ministryLocations.id, locationId), eq(ministryLocations.pinCheck, true)));
      }
    }
    const published = input.published ?? current.published;
    if (published && !details) {
      const [name] = await tx.select().from(ministryProfileFields).where(and(
        eq(ministryProfileFields.tenantId, id), eq(ministryProfileFields.field, "name"), eq(ministryProfileFields.visibility, "public"),
      ));
      if (!name) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    }
    const version = current.version + 1;
    await tx.update(ministryProfiles).set({ published, version }).where(eq(ministryProfiles.tenantId, id));
    if (published !== current.published) fields.push("published");
    const locations = input.locations ? locationChanges(beforeLocations, await profileLocations(tx, id)) : [];
    await audit(tx, id, user, "ministry.profile.save", id, { version, fields, locations });
    return { published, version };
  });
}

export async function ministryProfileImage(db: Database, storage: (subject: string | null) => StorageAdapter, tenant: string, rawField: string, user?: string) {
  const parsed = profileImageField.safeParse(rawField);
  if (!parsed.success) throw missing();
  const field = parsed.data;
  const image = user ? await inMinistry(db, user, tenant, async (tx, id) => {
    const [setting] = await tx.select({ value: ministryProfileFields.value }).from(ministryProfileFields).where(and(
      eq(ministryProfileFields.tenantId, id), eq(ministryProfileFields.field, field),
    ));
    return typeof setting?.value === "string" ? chosenImage(tx, id, setting.value) : undefined;
  }) : await publicProjection<Image>(db, tenant, field);
  if (!image) throw missing();
  return storage(user ?? null).presignDownload(image.key, image.name, { inlineImage: image.mime });
}
