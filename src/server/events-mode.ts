import { communitiesEnabled } from "./communities-mode";
import { screensOpen, stagingScreens } from "./staging-screens";

export function eventsEnabled(env: Record<string, string | undefined> = process.env) {
  return screensOpen(env) && communitiesEnabled(env);
}

export function checkinScreenEnabled(env: Record<string, string | undefined>) {
  return eventsEnabled(env) && (stagingScreens(env) || env.HARVEST_EVENT_CHECKINS === "1");
}
