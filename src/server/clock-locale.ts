import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { clockLocaleFrom } from "@/lib/clock";

/** The signed-in person's clock locale, once per request. A saved language other than the app's own wins over the browser's. */
export const clockLocale = cache(async (userId: string) => {
  const [requestHeaders, appLocale] = await Promise.all([headers(), getLocale()]);
  const [user] = await getDb().select({ locale: users.locale }).from(users).where(eq(users.id, userId)).limit(1);
  const preference = user?.locale && !user.locale.toLowerCase().startsWith(appLocale) ? user.locale : null;
  return clockLocaleFrom(preference, requestHeaders.get("accept-language"));
});
