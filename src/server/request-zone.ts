import "server-only";
import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { userProfiles } from "@/db/schema";
import { readerZoneFrom, zoneCookie } from "@/lib/reader-zone";
import { isValidTimeZone } from "@/lib/time-zone";
import { withUser } from "./tenancy";

/**
 * The person's zone inside a route, read from what the route has: the one they chose in Language and region, else their device's (the cookie on the
 * request), else UTC. The same answer a personal page's `pageZone` gives, which reads the page's ambient headers instead.
 */
export async function requestZone(db: Database, userId: string, request: Request) {
  const [row] = await withUser(db, userId, (tx) => tx.select({ timeZone: userProfiles.timeZone }).from(userProfiles).where(eq(userProfiles.userId, userId))).catch(() => []);
  if (row?.timeZone && isValidTimeZone(row.timeZone)) return row.timeZone;
  const sent = request.headers.get("cookie")?.split(/;\s*/).find((part) => part.startsWith(`${zoneCookie}=`))?.slice(zoneCookie.length + 1);
  let value = sent;
  try { value = sent && decodeURIComponent(sent); } catch { /* A cookie that does not decode names no zone. */ }
  return readerZoneFrom(value) ?? "UTC";
}
