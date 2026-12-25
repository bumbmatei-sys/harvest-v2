import type { Pool, PoolClient } from "pg";
import { credentialBinding, openCredential } from "./credential-envelope";
import type { SocialProvider } from "./port";
import type { SocialProviderId } from "./types";

type Release = { id: string; tenantId: string; connectionId: string; provider: SocialProviderId; accountRef: string; envelope: unknown };

/**
 * Tells the provider about accounts a ministry removed. The database decides what is due, spaces the tries further apart each time and,
 * after the last one, leaves the in-app notice for owners and admins. Nothing about a credential or a provider answer is logged.
 */
export async function runSocialReleases(client: Pick<Pool | PoolClient, "query">, providerFor: (id: SocialProviderId) => SocialProvider, limit = 20) {
  const claimed = await client.query<{ releases: Release[] }>("select public.social_release_claim($1) as releases", [limit]);
  const result = { removed: 0, waiting: 0, gaveUp: 0 };
  for (const release of claimed.rows[0].releases) {
    let confirmed = false;
    try {
      const credential = openCredential(release.envelope, credentialBinding(release.tenantId, release.connectionId));
      await providerFor(release.provider).removeAccount(credential, release.accountRef);
      confirmed = true;
    } catch { /* Kept for the next try. */ }
    const finished = await client.query<{ outcome: string }>("select public.social_release_finish($1, $2) as outcome", [release.id, confirmed]);
    const { outcome } = finished.rows[0];
    if (outcome === "removed") result.removed++; else if (outcome === "gave_up") result.gaveUp++; else result.waiting++;
  }
  return result;
}
