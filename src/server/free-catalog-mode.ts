import { communitiesEnabled } from "./communities-mode";
import { screensOpen } from "./staging-screens";

export function freeCatalogEnabled(env: Record<string, string | undefined> = process.env) {
  return screensOpen(env) && env.VERCEL_ENV !== "production" && communitiesEnabled(env);
}
