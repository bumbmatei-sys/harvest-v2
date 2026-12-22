import { catalogRoute } from "@/server/free-catalog-route";
import { createCatalogItem, listCatalog } from "@/server/free-catalog";

type Params = { tenantId: string };
export const GET = catalogRoute<Params>((db, user, { tenantId }, request) => {
  const query = new URL(request.url).searchParams;
  return listCatalog(db, user, tenantId, query.get("after"), query.get("kind"), query.get("order"));
}, "read");
export const POST = catalogRoute<Params>(async (db, user, { tenantId }, request) =>
  createCatalogItem(db, user, tenantId, await request.json()), "write");
