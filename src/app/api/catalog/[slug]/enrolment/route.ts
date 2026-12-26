import { catalogRoute } from "@/server/free-catalog-route";
import { enrolInCatalogItem, leaveCourse } from "@/server/free-catalog";

export const POST = catalogRoute<{ slug: string }>((db, user, { slug }) => enrolInCatalogItem(db, user, slug), "write");
/** "Leave course": only the signed-in person, only for themselves; twice is the same as once. */
export const DELETE = catalogRoute<{ slug: string }>((db, user, { slug }) => leaveCourse(db, user, slug), "write");
