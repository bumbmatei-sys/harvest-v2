import "server-only";
import type { Database } from "../db/client";
import type { HarvestRow } from "../lib/harvest-inbox";
import { communityChatEnabled } from "./community-chat";
import { harvestConversations } from "./harvest-inbox";
import { messageCommunities, type MessageCommunity } from "./message-communities";

export type ChatCommunity = MessageCommunity;
/**
 * The personal Connect screen's reads (R5-4): every community conversation the person can read (private messages and chat channels, from the communities' own chat and message
 * reads, `harvestConversations`) and the communities where they can start a private message (published, chat on, direct messages open to members). Null when community chat is off.
 */
export async function personalChats(db: Database, userId: string): Promise<{ rows: HarvestRow[]; canMessage: ChatCommunity[] } | null> {
  if (!communityChatEnabled()) return null;
  const [rows, canMessage] = await Promise.all([
    harvestConversations(db, userId, null, { channels: "all" }),
    messageCommunities(db, userId, null),
  ]);
  return { rows: rows ?? [], canMessage };
}
