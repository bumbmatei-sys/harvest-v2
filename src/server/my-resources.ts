import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { resourceKey, type MyResource } from "../lib/my-resources";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

type ResourceRow = Omit<MyResource, "key">;

/** Library files in course and purchase order, using the caller's current access. */
export async function listMyResources(db: Database, user: string): Promise<MyResource[]> {
  if (!freeCatalogEnabled()) throw new AccessError(404, message("Errors.catalogItemNotFound"));
  return withUser(db, user, async (tx) => {
    const { rows: [row] } = await tx.execute<{ data: ResourceRow[] }>(sql`select public.catalog_my_resources() as data`);
    return row.data.map((resource) => ({ ...resource, key: resourceKey(resource.source, resource.slug, resource.fileId, resource.lessonId) }));
  });
}

/** Resolve a resource only if it is in the caller's currently readable library. */
export async function getMyResource(db: Database, user: string, ref: { slug: string; fileId: string; lessonId?: string | null }): Promise<MyResource | null> {
  const match = resourceKey(ref.lessonId ? "lesson" : "product", ref.slug, ref.fileId, ref.lessonId);
  return (await listMyResources(db, user)).find(({ key }) => key === match) ?? null;
}
