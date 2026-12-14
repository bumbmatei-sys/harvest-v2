import { communitiesEnabled } from "./communities-mode";
import { screensOpen } from "./staging-screens";

export function eventsEnabled(env: Record<string, string | undefined> = process.env) {
  return screensOpen(env) && communitiesEnabled(env);
}
