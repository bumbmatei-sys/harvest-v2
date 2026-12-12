import { catalogRoute } from "@/server/free-catalog-route";
import { listMyResources } from "@/server/my-resources";

export const GET = catalogRoute((db, user) => listMyResources(db, user), "read");
