import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { openServiceFile } from "@/server/serving";
import { openPrivateFile } from "@/server/storage";

// A shared part's file, read in Harvest by someone on that service's team (`?ministry=`). Checked on every request.
export async function GET(request: Request, { params }: { params: Promise<{ serviceId: string; position: string }> }) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const user = await verifiedUser(request), { serviceId, position } = await params;
    const ministry = new URL(request.url).searchParams.get("ministry") ?? "";
    return await openServiceFile(getDb(), user, ministry, serviceId, Number(position), openPrivateFile);
  } catch (error) { return errorResponse(error); }
}
