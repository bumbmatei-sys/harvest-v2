import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { inviteMember, listInvitations } from "@/server/access";
import { resolveLocale } from "@/i18n/locale";

const requestLocale = (request: Request) => resolveLocale(null, /(?:^|; )locale=([^;]*)/.exec(request.headers.get("cookie") ?? "")?.[1], request.headers.get("accept-language"));
export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try { const userId = await verifiedUser(request); return Response.json(await listInvitations(getDb(), userId, z.uuid().parse((await context.params).tenantId))); } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  try {
    verifyOrigin(request);
    const userId = await verifiedUser(request);
    return Response.json(await inviteMember(getDb(), userId, z.uuid().parse((await context.params).tenantId), await request.json(), requestLocale(request)), {
      status: 201, headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) { return errorResponse(error); }
}
