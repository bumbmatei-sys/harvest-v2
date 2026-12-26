import { getDb } from "@/db/client";
import { unreadMessages } from "@/server/home-body";
import { errorResponse, verifiedUser } from "@/server/http";
import { withTenant } from "@/server/tenancy";
import { z } from "zod";

export const runtime = "nodejs";
type Context = { params: Promise<{ tenantId: string }> };

/** Whether the member has unread messages they may read (the phone dock's Inbox dot); fetched after hydration so a slow chat read never delays a page. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await verifiedUser(request);
    const { tenantId } = await context.params;
    // Membership first: unreadMessages reads each source as the member and treats a refusal as "nothing", so a non-member is refused here.
    await withTenant(getDb(), actor, z.uuid().parse(tenantId), "workspace:read", async () => undefined);
    const unread = await unreadMessages(getDb(), actor, tenantId);
    return Response.json({ unread: (unread?.count ?? 0) > 0 }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
