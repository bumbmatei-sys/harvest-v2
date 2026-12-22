import { readingPlanQueue } from "@/server/reading-plans";
import { readingPlanStaffRoute } from "@/server/reading-plans-http";

export const GET = readingPlanStaffRoute(async ({ db, user }) => ({ items: await readingPlanQueue(db, user) }));
