import { createHmac, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { hashSecret } from "../lib/community-listing";
import { communityInviteLink } from "../lib/site-address";
import { communitySlug } from "./communities";
import { AccessError } from "./permissions";
import { chargeRateLimit, rateLimitResponse } from "./request-rate-limit";
import { withUser } from "./tenancy";
import { workerSettings } from "./worker-settings";

function signingKey() {
  const key = workerSettings.getStore()?.authSecret ?? process.env.BETTER_AUTH_SECRET;
  if (!key) throw new Error("COMMUNITY_MEMBER_INVITE_CONFIGURATION_REQUIRED");
  return key;
}

export function communityInviteHash(token: string) {
  return token.startsWith("m_") ? `m:${hashSecret(token.slice(2))}` : hashSecret(token);
}

export async function limitMemberInvitation(db: Database, user: string, operation: "manage" | "join") {
  const key = createHmac("sha256", signingKey()).update(`community-member-invite-rate:${operation}:${user}`).digest("hex");
  const limit = await chargeRateLimit(db, "community-member-invite:", key, 20, 60_000, Date.now(), Math.random() < 0.02);
  return limit.limited ? rateLimitResponse(limit.retryAfter) : null;
}

type Link = { generation: string; tokenHash: string; count: number };
type Settings = { enabled: boolean };
type Refusal = { outcome: "forbidden" | "disabled" };

export async function memberInvitation(db: Database, user: string, slug: string, action: "get" | "reset" | "settings", raw?: unknown) {
  const parsed = communitySlug.safeParse(slug);
  if (!parsed.success) throw new AccessError(404, message("Errors.communityNotFound"));
  const key = signingKey();
  const tokenFor = (generation: string) => createHmac("sha256", key).update(`community-member-invite:${generation}`).digest("hex");
  const enabled = action === "settings" ? z.object({ enabled: z.boolean() }).strict().parse(raw).enabled : null;
  const call = async (step: typeof action) => {
    const generation = randomUUID();
    const { rows: [row] } = await withUser(db, user, (tx) => tx.execute<{ result: Link | Settings | Refusal | null }>(sql`
      select public.community_member_invite_link(${parsed.data}, ${step}, ${generation}::uuid, ${hashSecret(tokenFor(generation))}, ${enabled}) as result`));
    return row.result;
  };
  let result = await call(action);
  // A link stored under an earlier signing key no longer derives to its stored hash: replace it rather than hand out a dead link.
  if (result && "generation" in result && result.tokenHash !== hashSecret(tokenFor(result.generation))) result = await call("reset");
  if (!result) throw new AccessError(404, message("Errors.communityNotFound"));
  if ("outcome" in result) {
    if (result.outcome === "forbidden") throw new AccessError(403, message("Errors.workspaceAccessDenied"));
    throw new AccessError(409, message("Errors.communityJoinUnavailable"));
  }
  if ("enabled" in result) return result;
  return { url: communityInviteLink(parsed.data, `m_${tokenFor(result.generation)}`), count: result.count };
}
