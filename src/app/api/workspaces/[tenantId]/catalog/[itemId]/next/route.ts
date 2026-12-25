import { catalogRoute } from "@/server/free-catalog-route";
import { nextCourseChoice, setNextCourse } from "@/server/next-course";

type Params = { tenantId: string; itemId: string };
export const GET = catalogRoute<Params>(async (db, user, { tenantId, itemId }) => nextCourseChoice(db, user, tenantId, itemId), "read");
export const PUT = catalogRoute<Params>(async (db, user, { tenantId, itemId }, request) =>
  setNextCourse(db, user, tenantId, itemId, await request.json()), "write");
