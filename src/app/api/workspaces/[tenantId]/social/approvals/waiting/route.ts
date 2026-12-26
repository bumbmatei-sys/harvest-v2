import { listWaitingPosts } from "@/server/social/approvals";
import { publishResponse } from "@/server/social/publish-http";

export const runtime = "nodejs";
export function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  const params = new URL(request.url).searchParams;
  return publishResponse(request, context, false, (db, user, { tenantId }, deps) =>
    listWaitingPosts(db, user, tenantId, { page: params.get("page") ?? undefined, first: params.get("first") ?? undefined }, deps));
}
