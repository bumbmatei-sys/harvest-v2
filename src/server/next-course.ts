import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { auditLogs, catalogItems } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

/**
 * U07-04: a course may name one other course of the ministry to offer to whoever finishes it. It is only an offer: nobody is enrolled, and a course
 * that is not published with its own page is not shown to learners.
 */
const uuid = z.uuid();
const input = z.strictObject({ nextId: z.uuid().nullable() });
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));

export async function nextCourseChoice(db: Database, user: string, workspace: string, itemId: string) {
  const id = uuid.parse(itemId);
  return withTenant(db, user, uuid.parse(workspace), "catalog:manage", async (tx, tenantId) => {
    const courses = and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.kind, "course"));
    const [item] = await tx.select({ nextId: catalogItems.nextItemId }).from(catalogItems).where(and(courses, eq(catalogItems.id, id)));
    if (!item) throw missing();
    const choices = await tx.select({ id: catalogItems.id, title: catalogItems.title }).from(catalogItems)
      .where(and(courses, ne(catalogItems.id, id), ne(catalogItems.state, "archived"))).orderBy(asc(catalogItems.title)).limit(100);
    return { nextId: item.nextId, choices };
  });
}

export async function setNextCourse(db: Database, user: string, workspace: string, itemId: string, raw: unknown) {
  const id = uuid.parse(itemId), { nextId } = input.parse(raw);
  return withTenant(db, user, uuid.parse(workspace), "catalog:manage", async (tx, tenantId) => {
    const course = (which: string) => and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.kind, "course"), eq(catalogItems.id, which));
    if (nextId === id || (nextId && !(await tx.select({ id: catalogItems.id }).from(catalogItems).where(course(nextId))).length)) throw missing();
    const [updated] = await tx.update(catalogItems).set({ nextItemId: nextId }).where(course(id)).returning({ id: catalogItems.id });
    if (!updated) throw missing();
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "catalog.course.next", targetId: id, metadata: nextId ? { next: nextId } : {} });
    return { nextId };
  });
}

/** The course to offer a learner who finished the one at this address; null when there is none to show. */
export async function nextCourseAfter(db: Database, slug: string) {
  return (await db.execute<{ data: { slug: string; title: string } | null }>(sql`select public.catalog_next_course(${slug}) as data`)).rows[0]?.data ?? null;
}
