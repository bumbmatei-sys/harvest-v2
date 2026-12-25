/**
 * "Report" on a public page (link in bio, its give page, a fundraiser's page) has its own switch, so it works wherever those pages are shown,
 * the hosted Worker included. `HARVEST_PUBLIC_REPORTS=enabled` turns it on; unset, it is on only outside production builds. Off, the link is not
 * shown and the address answers 404. A report only stores a row for Harvest's own review; nothing is sent to anyone.
 */
export function publicReportsEnabled(env: Record<string, string | undefined> = process.env) {
  const value = env.HARVEST_PUBLIC_REPORTS;
  if (value) return value === "enabled";
  return env.NODE_ENV !== "production" && env.VERCEL_ENV !== "production" && env.HARVEST_ENV !== "production";
}
