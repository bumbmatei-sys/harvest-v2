import { communitiesEnabled } from "./communities-mode";
import { screensOpen } from "./staging-screens";

/** L1 is synthetic/local only; the existing community enable flag cannot activate Live in production. */
export function communityLiveEnabled(env: Record<string, string | undefined> = process.env) {
  return screensOpen(env) && communitiesEnabled(env);
}
