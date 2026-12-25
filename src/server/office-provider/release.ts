import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import type { OfficeDeps } from "./connections";
import type { OfficePlatform } from "./port";
import { OfficeProviderError, type ConnectionKind } from "./types";

type Release = { id: string; provider: string; platform: OfficePlatform; profileRef: string; kind: ConnectionKind; ref: string | null; handoffRef: string | null; expiresAt: string | null; open: boolean };

/**
 * Disconnect at the provider what Harvest no longer uses (the release notes written by the database when the last use of an account goes). A note
 * stays until the provider confirms, so a failed call is tried again later. An account a live connection uses is never disconnected.
 * `revoked`: accounts the caller has just disconnected itself, settled without asking again.
 * Returns how many notes are settled.
 */
export async function releaseOfficeAccounts(db: Database, deps: { provider: Pick<OfficeDeps["provider"], "id" | "disconnect"> & Partial<Pick<OfficeDeps["provider"], "handoffAccount">>; credential: OfficeDeps["credential"]; now: OfficeDeps["now"] }, limit = 10, revoked: ReadonlySet<string> = new Set()): Promise<number> {
  const claimed = await db.execute<{ v: Release[] }>(sql`select public.office_release_claim(${limit}) as v`);
  let settled = 0;
  for (const note of claimed.rows[0].v) {
    if (note.provider !== deps.provider.id || note.open) continue;
    try {
      let ref = note.ref;
      if (!ref) {
        if (!deps.provider.handoffAccount) continue;
        // Only the handoff is asked: a failing account must not keep its own release from being learnt.
        const result = await deps.provider.handoffAccount(deps.credential, { platform: note.platform, profileRef: note.profileRef, handoffRef: note.handoffRef! })
          .catch((error) => { if (error instanceof OfficeProviderError && error.code === "NOT_FOUND") return { state: "none" } as const; throw error; });
        if (result.state === "pending" && note.expiresAt && new Date(note.expiresAt) > deps.now()) continue;
        ref = result.state === "connected" ? result.accountRef : null;
      }
      await db.transaction(async (tx) => {
        if (ref && !revoked.has(ref)) {
          const used = await tx.execute<{ v: boolean }>(sql`select public.office_account_in_use(${note.provider}, ${ref}) as v`);
          if (!used.rows[0].v) {
            try { await deps.provider.disconnect(deps.credential, { ref, platform: note.platform, kind: note.kind, profileRef: note.profileRef }); }
            catch (error) { if (!(error instanceof OfficeProviderError && error.code === "NOT_FOUND")) throw error; }
          }
        }
        await tx.execute(sql`select public.office_release_done(${note.id}::uuid)`);
      });
      settled += 1;
    } catch (error) {
      // The provider did not confirm: the note stays for the next round.
      if (!(error instanceof OfficeProviderError)) throw error;
    }
  }
  return settled;
}
