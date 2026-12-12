import "server-only";
import type { Database } from "../db/client";
import { resourceKey, type MyResource } from "../lib/my-resources";
import { courseResourceFiles } from "./catalog-assets";
import { getCatalogContent, listMyLearning, listMyPurchases } from "./free-catalog";
import { AccessError } from "./permissions";

/** An item that stopped being readable between the list read and its own read (unpublished, access ended) is left out, never shown. */
const unavailable = (error: unknown) => { if (error instanceof AccessError && error.status === 404) return null; throw error; };
/** Items read at once: each read is its own short transaction, so a person with many courses does not hold the pool. */
const batch = 4;
async function inBatches<T, R>(rows: readonly T[], read: (row: T) => Promise<R>) {
  const out: R[] = [];
  for (let at = 0; at < rows.length; at += batch) out.push(...await Promise.all(rows.slice(at, at + batch).map(read)));
  return out;
}

type Course = { slug: string; title: string };
type Product = { slug: string; title: string };
async function courseFiles(db: Database, user: string, course: Course): Promise<MyResource[]> {
  const files = await courseResourceFiles(db, user, course.slug).catch(unavailable);
  return (files ?? []).map((file) => ({ key: resourceKey("lesson", course.slug, file.fileId, file.lessonId), source: "lesson", slug: course.slug,
    itemTitle: course.title, lessonId: file.lessonId, lessonTitle: file.lessonTitle, fileId: file.fileId, name: file.name, mime: file.mime, size: file.size }));
}
async function productFiles(db: Database, user: string, product: Product): Promise<MyResource[]> {
  const content = await getCatalogContent(db, user, product.slug).catch(unavailable);
  return (content?.files ?? []).map((file) => ({ key: resourceKey("product", product.slug, file.id), source: "product", slug: product.slug,
    itemTitle: product.title, lessonId: null, lessonTitle: null, fileId: file.id, name: file.name, mime: null, size: null }));
}

/**
 * Library > Resources (Harvest Mobile FA-7): every file the signed-in person can open, across ministries. Only their own grants are read
 * (`catalog_my_learning` and `catalog_my_purchases`, at most 50 each); each course's files come from `catalog_assets(slug, 'resources')`, which
 * checks their active enrolment again and returns only files on published lessons, and each product's from `catalog_access(slug, 'content')`.
 * Courses first in My learning's order (latest activity), then products newest first; files in course order. No migration: it composes the
 * existing reads (one read per item; a single read function is listed as server follow-up).
 */
export async function listMyResources(db: Database, user: string): Promise<MyResource[]> {
  const [courses, purchases] = await Promise.all([listMyLearning(db, user), listMyPurchases(db, user)]);
  const products = purchases.filter((row) => row.kind === "download");
  const lessons = await inBatches(courses, (course) => courseFiles(db, user, course));
  const owned = await inBatches(products, (product) => productFiles(db, user, product));
  return [...lessons.flat(), ...owned.flat()];
}

/**
 * One resource of the person's library, or null when it is not theirs to open: the item must be among their own courses or owned downloads, and
 * the file must be on a published lesson of that course (with `lessonId`) or among that download's files.
 */
export async function getMyResource(db: Database, user: string, ref: { slug: string; fileId: string; lessonId?: string | null }): Promise<MyResource | null> {
  if (ref.lessonId) {
    const course = (await listMyLearning(db, user)).find((row) => row.slug === ref.slug);
    if (!course) return null;
    return (await courseFiles(db, user, course)).find((row) => row.lessonId === ref.lessonId && row.fileId === ref.fileId) ?? null;
  }
  const product = (await listMyPurchases(db, user)).find((row) => row.slug === ref.slug && row.kind === "download");
  if (!product) return null;
  return (await productFiles(db, user, product)).find((row) => row.fileId === ref.fileId) ?? null;
}
