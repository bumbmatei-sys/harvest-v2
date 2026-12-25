import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { plainName, resourceKey, type MyResource } from "../lib/my-resources";
import { publicLanding } from "./catalog-landing";
import { getPublicCatalogItem } from "./free-catalog";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

type ResourceRow = Omit<MyResource, "key" | "title" | "ministry" | "hasCover">;

/** Library files in course and purchase order, using the caller's current access. */
export async function listMyResources(db: Database, user: string): Promise<MyResource[]> {
  if (!freeCatalogEnabled()) throw new AccessError(404, message("Errors.catalogItemNotFound"));
  const rows = await withUser(db, user, async (tx) => (await tx.execute<{ data: ResourceRow[] }>(sql`select public.catalog_my_resources() as data`)).rows[0].data);
  // Each item's published name and cover, by the same public reads its page uses; an item that answers neither keeps its files without them.
  const items = new Map(await Promise.all([...new Set(rows.map((row) => row.slug))].map(async (slug) => {
    const [landing, item] = await Promise.all([publicLanding(db, slug, user).catch(() => null), getPublicCatalogItem(db, slug, user).catch(() => null)]);
    return [slug, { ministry: landing?.host ?? null, hasCover: Boolean(item?.hasCover), files: rows.filter((row) => row.slug === slug).length }] as const;
  })));
  return rows.map((resource) => {
    const { files, ...item } = items.get(resource.slug)!;
    return { ...resource, ...item, key: resourceKey(resource.source, resource.slug, resource.fileId, resource.lessonId),
      title: resource.source === "product" && files === 1 ? resource.itemTitle : plainName(resource.name) };
  });
}

/** Resolve a resource only if it is in the caller's currently readable library. */
export async function getMyResource(db: Database, user: string, ref: { slug: string; fileId: string; lessonId?: string | null }): Promise<MyResource | null> {
  const match = resourceKey(ref.lessonId ? "lesson" : "product", ref.slug, ref.fileId, ref.lessonId);
  return (await listMyResources(db, user)).find(({ key }) => key === match) ?? null;
}
