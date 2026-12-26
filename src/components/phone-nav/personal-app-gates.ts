import "server-only";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { communityChatEnabled } from "@/server/community-chat";
import { communitiesEnabled } from "@/server/communities-mode";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import type { PersonalAppGates } from "@/lib/phone-apps";

/**
 * The personal dock's and grid's gated screens, read on the server with the same guards the screens use (`/account/connect`, `/account/churches`,
 * `/account/saved`, `/account/communities`), so a tile shows only where its page opens. Saved always shows: pins work without Discover, and Settings has no row for it.
 */
export function personalAppGates(env: Record<string, string | undefined> = process.env): PersonalAppGates {
  return { connect: communityChatEnabled(env), churches: churchDirectoryListingEnabled(env), saved: true, communities: communitiesEnabled(env), tools: freeCatalogEnabled(env) };
}
