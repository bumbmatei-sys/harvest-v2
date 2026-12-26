import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Row-level security on most ministry tables asks only which ministry `app.tenant_id` names, so whoever sets it opens that
 * ministry's rows. Application code may set it in these places and nowhere else; each says why the id it sets can be trusted.
 * A new place fails here until it has been reviewed and added with its reason. Database functions in the migrations are
 * reviewed with their migrations and are not scanned.
 */
const allowed: Record<string, { places: number; why: string }> = {
  "src/server/tenancy.ts": { places: 1, why: "withTenant runs the caller's work only after reading the caller's own membership row for that ministry and checking the permission." },
  "src/server/events.ts": { places: 1, why: "Set only from the signed-in person's own membership row; empty when there is none." },
  "src/server/access.ts": { places: 1, why: "The id is returned by the invitation-accept database function after it matched the token and the account; never taken from the request." },
  "src/server/workspaces.ts": { places: 1, why: "A new ministry: the id is generated on the server just before the insert." },
  "src/server/social/webhook.ts": { places: 1, why: "After the signature is verified, the id comes from our own connection record for the provider account, never from the payload." },
  "src/server/webhooks/receiver.ts": { places: 1, why: "The id belongs to the server-configured connection whose signature verified the body." },
  "src/server/restore-journal/replay.ts": { places: 1, why: "Operator script on an isolated restored copy, run with the owner login, not reachable from a request; ids come from the sealed record." },
  "src/server/crm-identifier-maintenance.ts": { places: 1, why: "Operator script run as the database owner, not reachable from a request; ids are read from the database itself." },
};

const setsTenant = /set_config\s*\(\s*\\?['"`]app\.tenant_id|\bset\s+(?:local\s+|session\s+)?app\.tenant_id\b/gi;
// A setting name that is not written out could name app.tenant_id without matching the pattern above. `set_config(...)` in a comment is not a call.
const computedName = /set_config\s*\(\s*(?!\.\.\.|\\?['"`][a-z_]+\.[a-z_]+\\?['"`])/gi;

const sources = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const path = join(directory, entry.name);
  if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sources(path);
  return /\.(?:[cm]?[jt]sx?|sql)$/.test(entry.name) ? [path] : [];
});
const matches = (pattern: RegExp) => Object.fromEntries(["src", "cloudflare"].flatMap(sources)
  .map((path) => [path.replaceAll("\\", "/"), readFileSync(path, "utf8").match(pattern)?.length ?? 0] as const)
  .filter(([, count]) => count > 0));

describe("U01: who may set the ministry scope", () => {
  it("app.tenant_id is set only in the reviewed places", () => {
    expect(matches(setsTenant)).toEqual(Object.fromEntries(Object.entries(allowed).map(([path, { places }]) => [path, places])));
  });

  it("every database setting name is written out", () => {
    expect(matches(computedName)).toEqual({});
  });
});
