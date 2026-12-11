import { catalogRoute } from "@/server/free-catalog-route";
import { readStoreAnalytics } from "@/server/store-analytics";

export const GET = catalogRoute<{ tenantId: string }>(
  (db, user, { tenantId }) => readStoreAnalytics(db, user, tenantId),
  "read",
);
