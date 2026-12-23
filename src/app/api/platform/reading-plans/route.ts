import { publishedReadingPlansForStaff, readingPlanQueue } from "@/server/reading-plans";
import { readingPlanStaffRoute } from "@/server/reading-plans-http";

/** The review queue, or with `?state=published&page=` the published plans, to take one down. */
export const GET = readingPlanStaffRoute(async ({ db, user, request }) => {
  const query = new URL(request.url).searchParams;
  return query.get("state") === "published" ? publishedReadingPlansForStaff(db, user, query.get("page") ?? undefined) : { items: await readingPlanQueue(db, user) };
});
