import { catalogRoute } from "@/server/free-catalog-route";
import { getItemAuthor, setItemAuthor } from "@/server/authors";

type Params = { tenantId: string; itemId: string };
export const GET = catalogRoute<Params>(async (db, user, { tenantId, itemId }) => getItemAuthor(db, user, tenantId, itemId), "read");
export const PUT = catalogRoute<Params>(async (db, user, { tenantId, itemId }, request) =>
  setItemAuthor(db, user, tenantId, itemId, await request.json()), "write");
