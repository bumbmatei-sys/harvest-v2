import { catalogRoute } from "@/server/free-catalog-route";
import { readStoreYourAccess } from "@/server/store-your-access";

export const GET = catalogRoute<{ tenantId: string }>(
  (db, user, { tenantId }, request) => readStoreYourAccess(db, user, tenantId, new URL(request.url).searchParams),
  "read",
);
