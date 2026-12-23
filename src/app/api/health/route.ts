import { getDb } from "@/db/client";
import { healthy } from "@/server/health";

export const dynamic = "force-dynamic";
export async function GET() {
  const ok = await healthy(getDb);
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
