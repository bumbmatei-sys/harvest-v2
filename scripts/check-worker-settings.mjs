#!/usr/bin/env node
// After a deploy: names the limit settings the Worker does not have. They are Worker secrets, which a deploy keeps (a plain variable typed
// into the dashboard is removed by the next deploy). Reads `wrangler secret list` on stdin; prints names only, never a value.
import { pathToFileURL } from "node:url";

export const LIMIT_SETTINGS = [
  "HARVEST_SIGNIN_SEND_PER_MINUTE", "HARVEST_SIGNIN_SEND_PER_HOUR", "HARVEST_SIGNIN_CHECK_PER_MINUTE", "HARVEST_SIGNIN_REQUESTS_PER_MINUTE",
  "HARVEST_SIGNIN_MAILS_PER_DAY", "HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE", "HARVEST_CALENDAR_FEED_READS_PER_MINUTE", "HARVEST_EXPORTS_PER_HOUR",
];

export function missingSettings(listing, wanted = LIMIT_SETTINGS) {
  const found = new Set(JSON.parse(listing).map((secret) => secret.name));
  return wanted.filter((name) => !found.has(name));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let listing = "";
  for await (const chunk of process.stdin) listing += chunk;
  try {
    const missing = missingSettings(listing);
    for (const name of missing) console.log(`::warning title=Limit setting missing::${name} is not set on this Worker: the built-in value, or no limit, applies.`);
    if (!missing.length) console.log("Every limit setting is set.");
  } catch {
    console.log("::warning title=Limit settings not checked::The list of Worker secrets could not be read.");
  }
}
