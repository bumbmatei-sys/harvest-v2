import { z } from "zod";
import { getDb } from "@/db/client";
import { errorResponse, verifiedUser } from "@/server/http";
import { listPersonalServing } from "@/server/personal-serving";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";

const headers = { "Cache-Control": "private, no-store" };
const query = z.instanceof(URLSearchParams).refine(params => params.size === new Set(params.keys()).size)
  .transform(params => Object.fromEntries(params));

export async function GET(request: Request) {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  try {
    const userId = await verifiedUser(request);
    const opts = query.parse(new URL(request.url).searchParams);
    const rows = await listPersonalServing(getDb(), userId, opts);
    return Response.json(rows, { headers });
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set("Cache-Control", headers["Cache-Control"]);
    return response;
  }
}
