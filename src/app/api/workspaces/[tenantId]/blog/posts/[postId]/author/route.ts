import { articleByline } from "@/server/authors";
import { blogRoute } from "@/server/blog-route";

// Whether this article names its writer: the writer's own yes, apart from courses and products.
export const runtime = "nodejs";
type Params = { tenantId: string; postId: string };
export const GET = blogRoute<Params>(({ db, user, params }) => articleByline(db, user, params.tenantId, params.postId), false);
export const PUT = blogRoute<Params>(({ db, user, params, body }) => articleByline(db, user, params.tenantId, params.postId, body), true);
