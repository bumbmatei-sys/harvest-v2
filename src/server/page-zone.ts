import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getDb } from "@/db/client";
import { userProfiles } from "@/db/schema";
import { timeZoneOrDefault, isValidTimeZone } from "@/lib/time-zone";
import { readerZone } from "./reader-zone";
import { requestSession } from "./request-session";
import { withUser } from "./tenancy";
import { getWorkspace } from "./workspaces";

/** The time zone a signed-in person chose in Language and region; undefined keeps their device's. */
export const chosenZone = cache(async () => {
  const session = await requestSession().catch(() => null);
  if (!session) return undefined;
  const [row] = await withUser(getDb(), session.user.id, (tx) => tx.select({ timeZone: userProfiles.timeZone }).from(userProfiles).where(eq(userProfiles.userId, session.user.id))).catch(() => []);
  return row?.timeZone && isValidTimeZone(row.timeZone) ? row.timeZone : undefined;
});

/**
 * The zone a page's dates are written in (lots-of-data rule: a day is the ministry's day; on a personal page it is the person's). A ministry's pages
 * use the ministry's zone; everything else the person's own, else their device's (the cookie), and UTC only while neither is known.
 */
export const pageZone = cache(async () => {
  const workspace = (await headers()).get("x-harvest-workspace");
  if (workspace) {
    const session = await requestSession().catch(() => null);
    const ministry = session ? await getWorkspace(getDb(), session.user.id, workspace).catch(() => null) : null;
    if (ministry) return timeZoneOrDefault(ministry.timeZone);
  }
  return (await chosenZone()) ?? (await readerZone()) ?? "UTC";
});
