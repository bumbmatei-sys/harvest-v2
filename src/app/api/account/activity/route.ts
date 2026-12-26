import { getDb } from "@/db/client";
import { message } from "@/i18n/messages";
import { errorResponse, verifiedUser } from "@/server/http";
import { listPersonalActivity } from "@/server/personal-activity";
import { AccessError } from "@/server/permissions";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request);
    const params = new URL(request.url).searchParams;
    if (new Set(params.keys()).size !== params.size) {
      throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    }
    const activity = await listPersonalActivity(getDb(), user, Object.fromEntries(params));
    return Response.json({ activity }, { headers });
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set("Cache-Control", headers["Cache-Control"]);
    return response;
  }
}
