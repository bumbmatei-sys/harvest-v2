import { blogRoute } from "@/server/blog-route";
import { z } from "zod";
import { createBlogPost } from "@/server/blog";

export const runtime = "nodejs";
type Params = { tenantId: string };
// The list's "New article" sends an empty object; a project's "Write a mission report" names the project.
const input = z.object({ campaignId: z.uuid().optional() }).optional();
export const POST = blogRoute<Params>(({ db, user, params, body }) => createBlogPost(db, user, params.tenantId, undefined, input.parse(body)?.campaignId), true);
