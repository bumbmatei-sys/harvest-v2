import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { handleProblem } from "@/lib/link-in-bio";

export async function GET(request: Request, context: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await context.params;
  if (!z.uuid().safeParse(tenantId).success) return new Response(null, { status: 404 });
  const fallback = () => new Response(null, { status: 302, headers: { Location: `/creators/${tenantId}/catalog${new URL(request.url).search}`, "Cache-Control": "no-store" } });
  if (!linkInBioEnabled()) return fallback();
  const { rows: [row] } = await getDb().execute<{ handle: string | null }>(
    sql`select public.ministry_address(${tenantId}::uuid,null) as handle`);
  if (!row.handle || handleProblem(row.handle)) return fallback();
  return new Response(null, { status: 301, headers: { Location: `/@${row.handle}${new URL(request.url).search}` } });
}
