import { communitiesEnabled } from "./communities-mode";

export function eventsEnabled(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV !== "production" && communitiesEnabled(env);
}
