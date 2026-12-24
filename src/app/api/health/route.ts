import { getDb } from "@/db/client";
import { healthy } from "@/server/health";
import { throttlePublicRead } from "@/server/public-read-limit";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const ok = await healthy(getDb);
  // Counted only when the database answers, so the limiter can never make a failing check wait.
  const limited = ok ? await throttlePublicRead(request, "health") : null;
  if (limited) return limited;
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
