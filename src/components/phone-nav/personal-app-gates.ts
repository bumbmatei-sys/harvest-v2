import "server-only";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { communityChatEnabled } from "@/server/community-chat";
import { communitiesEnabled } from "@/server/communities-mode";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { discoverGateOpen } from "@/server/discover/gate";
import type { PersonalAppGates } from "@/lib/phone-apps";

/**
 * The personal dock's and grid's gated screens, read on the server with the same guards the screens use (`/account/connect`, `/account/churches`,
 * `/account/saved`, `/account/communities`), so a tile shows only where its page opens.
 */
export function personalAppGates(env: Record<string, string | undefined> = process.env): PersonalAppGates {
  return { connect: communityChatEnabled(env), churches: churchDirectoryListingEnabled(env), saved: discoverGateOpen(env), communities: communitiesEnabled(env), tools: freeCatalogEnabled(env) };
}
