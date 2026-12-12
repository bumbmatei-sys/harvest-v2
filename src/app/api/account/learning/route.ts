import { catalogRoute } from "@/server/free-catalog-route";
import { listMyLearning } from "@/server/free-catalog";

export const GET = catalogRoute((db, user) => listMyLearning(db, user), "read");
