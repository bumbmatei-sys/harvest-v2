import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  communityAppeals, communityApplications, communityInvites, communityChannelMembers, communityChannelReads, communityChannels, communityChatState, communityComments, communityDmBlocks,
  communityDmConversations, communityDmMessages, communityDmParticipants, communityDmReportEvidence, communityEventReplays, communityExits,
  communityFiles, communityHarvestReports, communityLikes, communityLiveDonationLinks, communityLiveEvents, communityLiveHeartbeats,
  communityLiveNotes, communityMemberInviteLinks, communityMemberProfiles, communityMemberships, communityMessageReactions, communityMessages, communityModerationActions,
  communityNotifications, communityPosts, communityReports, communitySupportThreads, communityViewPresence, communityWarnings, communities, entitlements,
} from "@/db/schema";
import { createCategory, createCommunity } from "@/server/communities";
import { saveChatChannel, sendChatMessage } from "@/server/community-chat";
import { openSupport } from "@/server/community-support";
import { dmReport, dmStart } from "@/server/community-dm";
import { saveComment, savePost } from "@/server/community-forum";
import { reportContent, warnMember } from "@/server/community-moderation";
import { saveEvent, setEventPlacement, transitionEvent } from "@/server/events";
import type { MatrixCase, MatrixFixture } from "./cases";
import { coverIntent } from "./event-storage";
import type { Actor, ExtraUser } from "./fixture";

/** Community relationships beside the ministry roles. The ministry owner created the community, so they are its owner. */
export const communityPeople = {
  member: { label: "community member", user: "matrix-community-member" },
  moderator: { label: "community moderator", user: "matrix-community-moderator" },
  admin: { label: "community admin", user: "matrix-community-admin" },
  applicant: { label: "community applicant", user: "matrix-community-applicant" },
  banned: { label: "banned community member", user: "matrix-community-banned" },
} satisfies Record<string, ExtraUser>;
export const communityUsers: ExtraUser[] = Object.values(communityPeople);
const users = communityUsers.map(({ user }) => user);
/** A member who is not a caller: their posts, messages and profile are what callers report, read and moderate. */
const author = "matrix-community-author";
const roles = { member: "member", moderator: "moderator", admin: "admin", applicant: "member", banned: "member" } as const;
const statuses = { member: "active", moderator: "active", admin: "active", applicant: "pending", banned: "banned" } as const;
const local = "Synthetic matrix community";
const foreign = "Synthetic other ministry community";
const slug = "matrix-community-space";
const otherSlug = "matrix-community-other";
const text = (label: string) => `Synthetic ${label} ${randomUUID().slice(0, 8)}`;
const doc = (value: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: value }] }] });
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

/** The relationship sets each route documents. The ministry owner and admin are chat staff through their ministry role. */
const { member: cMember, moderator: cModerator, admin: cAdmin } = communityPeople;
const sets = {
  /** Active community members: the forum, profile and member pages. */
  members: ["owner", cMember.label, cModerator.label, cAdmin.label],
  /** Hosts: owners, admins and moderators of the community. */
  hosts: ["owner", cModerator.label, cAdmin.label],
  /** Chat readers: active members plus the ministry's owners and admins. */
  chat: ["owner", "admin", cMember.label, cModerator.label, cAdmin.label],
  chatHosts: ["owner", "admin", cModerator.label, cAdmin.label],
  chatAdmins: ["owner", "admin", cAdmin.label],
  /** Live events are run by the ministry's owners and admins; members watch. */
  liveStaff: ["owner", "admin"],
  liveReaders: ["owner", "admin", cMember.label, cModerator.label, cAdmin.label],
} as const;
type Set = keyof typeof sets;
const inSet = (set: Set) => (actor: Actor) => (sets[set] as readonly string[]).includes(actor.label);
/** Members who are refused an action above their rank receive the route's 403; everyone else receives the neutral 404. */
const rankRefusal = (set: Set) => (actor: Actor) => (sets.members as readonly string[]).includes(actor.label) && !inSet(set)(actor) ? 403 : undefined;
/** Any community member refused an action on someone else's record receives the route's 403. */
const refuseMembers = (actor: Actor) => (sets.members as readonly string[]).includes(actor.label) ? 403 : undefined;
const refuseChat = (actor: Actor) => (sets.chat as readonly string[]).includes(actor.label) ? 403 : undefined;
const chatRefusal = (set: Set) => (actor: Actor) => (sets.chat as readonly string[]).includes(actor.label) && !inSet(set)(actor) ? 403 : undefined;

export async function seedCommunityMembers(fixture: MatrixFixture) {
  const { admin, db, people } = fixture;
  const community = await createCommunity(db, people.owner, people.tenant, { name: local, slug });
  const other = await createCommunity(db, people.outsider, people.other, { name: foreign, slug: otherSlug });
  await admin.query("UPDATE communities SET status = 'published', dm_policy = 'members', visibility = 'unlisted', allow_open = true, member_invites_enabled = true WHERE id = ANY($1)", [[community.id, other.id]]);
  for (const [key, person] of Object.entries(communityPeople)) {
    await admin.query("INSERT INTO community_memberships (tenant_id, community_id, user_id, role, status, joined_at) VALUES ($1, $2, $3, $4, $5, now())",
      [people.tenant, community.id, person.user, roles[key as keyof typeof roles], statuses[key as keyof typeof statuses]]);
    await admin.query("INSERT INTO entitlements (tenant_id, user_id, resource_type, resource_id, source) VALUES ($1, $2, 'community', $3, 'admin_grant')",
      [people.tenant, person.user, community.id]);
  }
  await admin.query("INSERT INTO users (id, name, email) VALUES ($1, $1, $1 || '@example.invalid')", [author]);
  await admin.query("INSERT INTO community_memberships (tenant_id, community_id, user_id, role, status, joined_at) VALUES ($1, $2, $3, 'member', 'active', now())",
    [people.tenant, community.id, author]);
  await admin.query("INSERT INTO entitlements (tenant_id, user_id, resource_type, resource_id, source) VALUES ($1, $2, 'community', $3, 'admin_grant')",
    [people.tenant, author, community.id]);
  const { ownCommunityProfile } = await import("@/server/community-profile-details");
  await ownCommunityProfile(db, author, slug, "save", { version: 0, displayName: "Synthetic author", visibility: "members" });
  const category = await createCategory(db, people.owner, people.tenant, community.id, { name: "Synthetic matrix topic" });
  const general = String((await admin.query("SELECT id FROM community_channels WHERE community_id = $1 ORDER BY created_at LIMIT 1", [community.id])).rows[0].id);
  const otherGeneral = String((await admin.query("SELECT id FROM community_channels WHERE community_id = $1 ORDER BY created_at LIMIT 1", [other.id])).rows[0].id);
  const dm = await dmStart(db, cMember.user, slug, { targetUserId: cModerator.user, body: text("private message"), client_id: randomUUID() }) as unknown as
    { conversationId: string; message: { id: string } };
  if (!dm.message) throw new Error(JSON.stringify(dm));
  const post = await savePost(db, cMember.user, slug, { categoryId: category.id, title: text("post"), body: doc(text("post body")) });
  return { community: community.id, other: other.id, category: category.id, general, otherGeneral, conversation: dm.conversationId, dmMessage: dm.message.id,
    post: String(post.id) };
}
type Records = Awaited<ReturnType<typeof seedCommunityMembers>>;

/** Puts every community relationship back, so a write by one caller (leaving, a ban, a mute) never changes the next caller's answer. */
async function restore({ admin, people }: MatrixFixture, records: Records) {
  await admin.query(`UPDATE community_memberships SET status = CASE user_id WHEN $3 THEN 'pending' WHEN $4 THEN 'banned' ELSE 'active' END, muted_until = NULL
    WHERE tenant_id = $1 AND community_id = $2 AND user_id = ANY($5)`,
  [people.tenant, records.community, communityPeople.applicant.user, communityPeople.banned.user, [...users, author]]);
  await admin.query("DELETE FROM community_dm_blocks WHERE community_id = $1", [records.community]);
  // Joining adds the caller; remove anyone who is not one of the community's fixed relationships.
  await admin.query("DELETE FROM community_memberships WHERE community_id = $1 AND NOT (user_id = ANY($2))", [records.community, [...users, author, people.owner]]);
  await admin.query("DELETE FROM entitlements WHERE resource_id = $1 AND NOT (user_id = ANY($2))", [records.community, [...users, author, people.owner]]);
  // Writes are rate limited per author; age earlier rows so each caller starts inside the limits.
  for (const table of ["community_messages", "community_dm_messages", "community_posts", "community_comments", "community_reports", "community_files"]) {
    await admin.query(`UPDATE ${table} SET created_at = created_at - interval '1 day' WHERE community_id = $1`, [records.community]);
  }
  await admin.query("DELETE FROM community_channels WHERE community_id = $1 AND id <> $2", [records.community, records.general]);
  await admin.query("DELETE FROM entitlements WHERE tenant_id = $1 AND resource_id = $2 AND user_id = ANY($3)", [people.tenant, records.community, users]);
  await admin.query("INSERT INTO entitlements (tenant_id, user_id, resource_type, resource_id, source) SELECT $1, unnest($3::text[]), 'community', $2, 'admin_grant'",
    [people.tenant, records.community, users]);
}

/** A new private message from the community member to the moderator in the seeded conversation. */
async function dmMessage(db: MatrixFixture["db"], records: Records, label: string) {
  const { dmSend } = await import("@/server/community-dm");
  const sent = await dmSend(db, cMember.user, slug, records.conversation, { body: text(label), client_id: randomUUID() }) as { message?: { id: string } };
  if (!sent.message) throw new Error(JSON.stringify(sent));
  // A reply keeps the conversation inside the unanswered-message limit.
  await dmSend(db, cModerator.user, slug, records.conversation, { body: text("reply"), client_id: randomUUID() });
  return { message: sent.message };
}
const message = async ({ db }: MatrixFixture, records: Records, author = cMember.user, channel = records.general) => {
  const result = await sendChatMessage(db, author, slug, channel, { client_id: randomUUID(), body: text("chat message") }) as { message?: { id: string } };
  if (!result.message) throw new Error(JSON.stringify(result));
  return result.message.id;
};
const post = async ({ db }: MatrixFixture, records: Records, author = cMember.user) =>
  String((await savePost(db, author, slug, { categoryId: records.category, title: text("post"), body: doc(text("post body")) })).id);
const comment = async (fixture: MatrixFixture, records: Records, author = cMember.user) =>
  String((await saveComment(fixture.db, author, slug, records.post, { body: text("reply") })).id);
const liveInput = () => ({ title: text("live"), videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", scheduledStart: at(5), state: "scheduled", version: 0 });
async function liveEvent({ db, people }: MatrixFixture, live = false, extra: Record<string, unknown> = {}) {
  const { saveLiveEvent } = await import("@/server/community-live");
  let event = await saveLiveEvent(db, people.owner, slug, null, { ...liveInput(), ...extra }) as { id: string; version: number };
  if (live) event = await saveLiveEvent(db, people.owner, slug, event.id, { ...liveInput(), state: "live", version: event.version }) as typeof event;
  return event;
}
/** A live event whose notes point at a ministry document, optionally published to members. */
async function notesEvent(fixture: MatrixFixture, records: Records, publish = false) {
  const { admin, db, people } = fixture;
  const { rows: [notes] } = await admin.query("INSERT INTO docs (tenant_id, title, owner_id) VALUES ($1, 'Synthetic notes', $2) RETURNING id", [people.tenant, people.owner]);
  await admin.query("INSERT INTO doc_pages (tenant_id, doc_id, title, created_by, content) VALUES ($1, $2, 'Synthetic page', $3, $4)",
    [people.tenant, notes.id, people.owner, JSON.stringify(doc("Synthetic notes"))]);
  const { id } = await liveEvent(fixture, false, { notesDocId: String(notes.id) });
  if (publish) {
    const { publishLiveNotes } = await import("@/server/community-live");
    await publishLiveNotes(db, people.owner, slug, id, { action: "publish" });
  }
  void records;
  return id;
}
async function placedEvent(fixture: MatrixFixture, records: Records) {
  const { db, people } = fixture;
  const eventId = randomUUID();
  await saveEvent(db, people.owner, people.tenant, eventId, { version: 0, title: text("event"), timeZone: "UTC", startsAt: at(15), endsAt: at(90),
    joinUrl: "https://event.example.invalid/synthetic-matrix" });
  await setEventPlacement(db, people.owner, people.tenant, eventId, records.community, true);
  const { rows: [{ version }] } = await fixture.admin.query("SELECT version FROM events WHERE id = $1", [eventId]);
  await transitionEvent(db, people.owner, people.tenant, eventId, { action: "publish", version: Number(version) });
  // A replay belongs to an event that has ended.
  await fixture.admin.query("UPDATE events SET starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' WHERE id = $1", [eventId]);
  return eventId;
}

async function profileVersion({ admin }: MatrixFixture, records: Records, actor: Actor) {
  const { rows } = await admin.query("SELECT version FROM community_member_profiles WHERE community_id = $1 AND user_id = $2", [records.community, actor.user ?? ""]);
  return Number(rows[0]?.version ?? 0);
}
type Prepare = NonNullable<MatrixCase<Records>["prepare"]>;
type Operation = Awaited<ReturnType<Prepare>>;
function row(
  path: string, method: MatrixCase<Records>["method"], set: Set, options: {
    status?: number; tables?: readonly [PgTable, ...PgTable[]]; deniedFor?: (actor: Actor) => 403 | 404 | undefined; scenario?: string;
    statusFor?: (actor: Actor) => number | undefined; allowedFor?: (actor: Actor) => boolean;
    prepare?: (fixture: MatrixFixture, records: Records, actor: Actor) => Partial<Operation> | Promise<Partial<Operation>>;
  } = {},
): MatrixCase<Records> {
  const { tables, prepare, ...rest } = options;
  return {
    path: path.startsWith("/api/") ? path : `/api/communities/[slug]${path}`, method, staff: [], denied: 404, allowedFor: inSet(set), ...rest,
    tables: tables ?? (method === "GET" ? undefined : [communityMemberships]),
    prepare: async (fixture, records, actor) => {
      await restore(fixture, records);
      const operation = await prepare?.(fixture, records, actor);
      return { ...operation, params: { slug, ...operation?.params }, excluded: [foreign, records.other, records.otherGeneral, ...operation?.excluded ?? []] };
    },
  } as MatrixCase<Records>;
}

const chatTables = [communityChannels, communityChannelMembers, communityMessages, communityMessageReactions, communityChannelReads, communityChatState] as const;
const dmTables = [communityDmConversations, communityDmParticipants, communityDmMessages, communityDmBlocks, communityReports, communityDmReportEvidence] as const;
const forumTables = [communityPosts, communityComments, communityLikes, communityReports, communityNotifications] as const;
const moderationTables = [communityMemberships, communityModerationActions, communityWarnings, communityAppeals, communityReports, communityPosts, communityComments] as const;
/** Someone other than the caller to message or block. */
const target = (actor: Actor) => actor.label === cAdmin.label ? cMember.user : cAdmin.user;
const participants = (actor: Actor) => actor.label === cMember.label || actor.label === cModerator.label;
const general = (_: MatrixFixture, records: Records) => ({ params: { channelId: records.general } });
const conversation = (_: MatrixFixture, records: Records) => ({ params: { conversationId: records.conversation } });

export const communityMemberCases: MatrixCase<Records>[] = [
  // Chat channels: readers see the rail; channel administration belongs to chat admins.
  row("/chat/channels", "GET", "chat"),
  row("/chat/channels", "POST", "chatAdmins", { tables: chatTables, deniedFor: chatRefusal("chatAdmins"), prepare: () => ({ body: { name: text("channel").slice(0, 40) } }) }),
  row("/chat/channels/[channelId]", "PUT", "chatAdmins", {
    tables: chatTables, deniedFor: chatRefusal("chatAdmins"),
    prepare: async ({ db, people }) => {
      const channel = await saveChatChannel(db, people.owner, slug, null, { name: text("channel").slice(0, 40) }) as unknown as { channel: { id: string } };
      return { params: { channelId: channel.channel.id }, body: { name: text("renamed").slice(0, 40) } };
    },
  }),
  row("/chat/channels/[channelId]", "DELETE", "chatAdmins", {
    tables: chatTables, deniedFor: chatRefusal("chatAdmins"),
    prepare: async ({ db, people }) => {
      const channel = await saveChatChannel(db, people.owner, slug, null, { name: text("channel").slice(0, 40) }) as unknown as { channel: { id: string } };
      return { params: { channelId: channel.channel.id } };
    },
  }),
  row("/chat/channels/[channelId]/members", "PUT", "chatAdmins", {
    tables: chatTables, deniedFor: chatRefusal("chatAdmins"),
    prepare: async ({ db, people }) => {
      const channel = await saveChatChannel(db, people.owner, slug, null, { name: text("invite").slice(0, 40), accessMode: "invite" }) as unknown as { channel: { id: string } };
      if (!channel.channel) throw new Error(JSON.stringify(channel));
      return { params: { channelId: channel.channel.id }, body: { userIds: [cMember.user] } };
    },
  }),
  row("/chat/channels/[channelId]/messages", "GET", "chat", { prepare: general }),
  row("/chat/channels/[channelId]/messages", "POST", "chat", {
    tables: chatTables, prepare: (fixture, records) => ({ ...general(fixture, records), body: { client_id: randomUUID(), body: text("chat message") } }),
  }),
  row("/chat/channels/[channelId]/mute", "PUT", "chat", { tables: chatTables, prepare: (fixture, records) => ({ ...general(fixture, records), body: { mute: "mentions_only" } }) }),
  row("/chat/channels/[channelId]/read", "PUT", "chat", { tables: chatTables, prepare: (fixture, records) => ({ ...general(fixture, records), body: { upTo: "0" } }) }),
  row("/chat/channels/[channelId]/selection", "GET", "chat", { prepare: general }),
  row("/chat/channels/reorder", "PUT", "chatAdmins", {
    tables: chatTables, deniedFor: chatRefusal("chatAdmins"), prepare: (_, records) => ({ body: { ids: [records.general] } }),
  }),
  row("/chat/messages/[messageId]", "PATCH", "chat", {
    tables: chatTables, allowedFor: (actor) => actor.label === cMember.label, deniedFor: refuseChat,
    prepare: async (fixture, records) => ({ params: { messageId: await message(fixture, records) }, body: { body: text("edited") } }),
  }),
  row("/chat/messages/[messageId]", "DELETE", "chat", {
    tables: chatTables, allowedFor: (actor) => actor.label === cMember.label, deniedFor: refuseChat,
    prepare: async (fixture, records) => ({ params: { messageId: await message(fixture, records) } }),
  }),
  row("/chat/messages/[messageId]/moderate", "POST", "chatHosts", {
    tables: chatTables, deniedFor: chatRefusal("chatHosts"),
    prepare: async (fixture, records) => ({ params: { messageId: await message(fixture, records) }, body: { action: "pin" } }),
  }),
  row("/chat/messages/[messageId]/reactions", "POST", "chat", {
    tables: chatTables, prepare: async (fixture, records) => ({ params: { messageId: await message(fixture, records) }, body: { emoji: "🙏" } }),
  }),
  row("/chat/messages/[messageId]/restore", "POST", "chat", {
    tables: chatTables, allowedFor: (actor) => actor.label === cMember.label, deniedFor: refuseChat,
    prepare: async (fixture, records) => {
      const id = await message(fixture, records);
      const { deleteChatMessage } = await import("@/server/community-chat");
      await deleteChatMessage(fixture.db, cMember.user, slug, id);
      return { params: { messageId: id } };
    },
  }),
  row("/chat/moderation/held", "GET", "chatHosts", { deniedFor: chatRefusal("chatHosts") }),
  row("/chat/reports", "GET", "chatHosts", { deniedFor: chatRefusal("chatHosts") }),
  row("/chat/reports", "POST", "chat", { tables: [communityReports], prepare: async (fixture, records) => ({
      body: { targetType: "message", targetId: await message(fixture, records, author), reason: "spam" },
    }),
  }),
  row("/chat/reports/[reportId]/decide", "POST", "chatHosts", {
    tables: moderationTables, deniedFor: chatRefusal("chatHosts"),
    prepare: async (fixture, records) => {
      const reported = await reportContent(fixture.db, cModerator.user, slug, { targetType: "message", targetId: await message(fixture, records), reason: "spam" }) as { id: string };
      return { params: { reportId: String(reported.id) }, body: { decision: "keep" } };
    },
  }),
  row("/chat/settings", "GET", "chatAdmins", { deniedFor: chatRefusal("chatAdmins") }),
  row("/chat/settings", "PUT", "chatAdmins", {
    tables: [communities], deniedFor: chatRefusal("chatAdmins"), prepare: () => ({ body: { chatEnabled: true, dmPolicy: "members" } }),
  }),
  row("/chat/state", "GET", "chat"),
  // Direct messages: the list and people search serve chat readers; a conversation answers only its two participants.
  row("/chat/dms", "GET", "chat"),
  row("/chat/dms", "POST", "chat", {
    tables: dmTables,
    prepare: (_, __, actor) => ({ body: { targetUserId: target(actor), body: text("private message"), client_id: randomUUID() } }),
  }),
  row("/chat/dms/people", "GET", "chat"),
  row("/chat/dms/preferences", "PUT", "chat", { tables: [communityMemberships], prepare: () => ({ body: { acceptMembers: true } }) }),
  row("/chat/dms/blocks", "POST", "chat", {
    tables: dmTables, prepare: (_, __, actor) => ({ body: { targetUserId: target(actor) } }),
  }),
  row("/chat/dms/blocks", "DELETE", "chat", {
    tables: dmTables, prepare: (_, __, actor) => ({ body: { targetUserId: target(actor) } }),
  }),
  row("/chat/dms/[conversationId]/messages", "GET", "chat", { allowedFor: participants, prepare: conversation }),
  row("/chat/dms/[conversationId]/messages", "POST", "chat", {
    tables: dmTables, allowedFor: participants,
    prepare: (fixture, records) => ({ ...conversation(fixture, records), body: { body: text("private reply"), client_id: randomUUID() } }),
  }),
  row("/chat/dms/[conversationId]/block", "POST", "chat", { tables: dmTables, allowedFor: participants, prepare: (fixture, records) => ({ ...conversation(fixture, records), body: {} }) }),
  row("/chat/dms/[conversationId]/unblock", "POST", "chat", { tables: dmTables, allowedFor: participants, prepare: (fixture, records) => ({ ...conversation(fixture, records), body: {} }) }),
  row("/chat/dms/[conversationId]/hide", "POST", "chat", { tables: dmTables, allowedFor: participants, prepare: (fixture, records) => ({ ...conversation(fixture, records), body: { hidden: false } }) }),
  row("/chat/dms/[conversationId]/mute", "POST", "chat", { tables: dmTables, allowedFor: participants, prepare: (fixture, records) => ({ ...conversation(fixture, records), body: { muted: false } }) }),
  row("/chat/dms/[conversationId]/read", "PUT", "chat", { tables: dmTables, allowedFor: participants, prepare: (fixture, records) => ({ ...conversation(fixture, records), body: { upTo: "0" } }) }),
  row("/chat/dms/[conversationId]/report", "POST", "chat", {
    tables: dmTables, allowedFor: (actor) => actor.label === cModerator.label,
    prepare: async ({ db }, records) => {
      const sent = await dmMessage(db, records, "reportable");
      return { params: { conversationId: records.conversation }, body: { messageId: sent.message.id, reason: "spam" } };
    },
  }),
  row("/chat/dms/messages/[messageId]", "PATCH", "chat", {
    tables: dmTables, allowedFor: (actor) => actor.label === cMember.label,
    prepare: async ({ db }, records) => {
      const sent = await dmMessage(db, records, "editable");
      return { params: { messageId: sent.message.id }, body: { body: text("edited") } };
    },
  }),
  row("/chat/dms/messages/[messageId]", "DELETE", "chat", {
    tables: dmTables, allowedFor: (actor) => actor.label === cMember.label,
    prepare: async ({ db }, records) => {
      const sent = await dmMessage(db, records, "deletable");
      return { params: { messageId: sent.message.id } };
    },
  }),
  row("/chat/dms/messages/[messageId]/restore", "POST", "chat", {
    tables: dmTables, allowedFor: (actor) => actor.label === cMember.label,
    prepare: async ({ admin, db }, records) => {
      const sent = await dmMessage(db, records, "restorable");
      await admin.query("UPDATE community_dm_messages SET deleted_at = now() WHERE id = $1", [sent.message.id]);
      return { params: { messageId: sent.message.id } };
    },
  }),
  row("/chat/dms/reports", "GET", "chatHosts"),
  row("/chat/dms/reports", "POST", "chat", {
    tables: dmTables, allowedFor: (actor) => actor.label === cModerator.label,
    prepare: async ({ db }, records) => {
      const sent = await dmMessage(db, records, "reportable");
      return { body: { messageId: sent.message.id, reason: "other" } };
    },
  }),
  // The moderator filed these reports, so the other chat hosts decide them.
  row("/chat/dms/reports/[reportId]/decide", "POST", "chatHosts", {
    tables: [...dmTables, communityModerationActions], allowedFor: (actor) => inSet("chatHosts")(actor) && actor.label !== cModerator.label,
    prepare: async ({ db }, records) => {
      const sent = await dmMessage(db, records, "reportable");
      const report = await dmReport(db, cModerator.user, slug, { messageId: sent.message.id, reason: "other" }) as unknown as { id: string };
      return { params: { reportId: String(report.id) }, body: { decision: "keep" } };
    },
  }),
  row("/chat/dms/reports/[reportId]/evidence", "POST", "chatHosts", {
    tables: dmTables, allowedFor: (actor) => inSet("chatHosts")(actor) && actor.label !== cModerator.label,
    prepare: async ({ db }, records) => {
      const sent = await dmMessage(db, records, "reportable");
      const report = await dmReport(db, cModerator.user, slug, { messageId: sent.message.id, reason: "other" }) as unknown as { id: string };
      return { params: { reportId: String(report.id) } };
    },
  }),
  // Forum: posts, replies, likes and reports by active members; edits by their author.
  row("/posts", "POST", "members", {
    tables: forumTables, prepare: (_, records) => ({ body: { categoryId: records.category, title: text("post"), body: doc(text("post body")) } }),
  }),
  row("/posts/[postId]", "PATCH", "members", {
    tables: forumTables, allowedFor: (actor) => actor.label === cMember.label, deniedFor: refuseMembers,
    prepare: async (fixture, records) => ({ params: { postId: await post(fixture, records) }, body: { categoryId: records.category, title: text("edited"), body: doc(text("edited body")) } }),
  }),
  row("/posts/[postId]", "DELETE", "members", {
    tables: forumTables, allowedFor: (actor) => actor.label === cMember.label, deniedFor: refuseMembers,
    prepare: async (fixture, records) => ({ params: { postId: await post(fixture, records) } }),
  }),
  row("/posts/[postId]/comments", "POST", "members", { tables: forumTables, prepare: (_, records) => ({ params: { postId: records.post }, body: { body: text("reply") } }) }),
  row("/posts/linkable-items", "GET", "hosts", { deniedFor: rankRefusal("hosts"), prepare: () => ({ query: new URLSearchParams({ kind: "course" }) }) }),
  row("/comments/[commentId]", "PATCH", "members", {
    tables: forumTables, allowedFor: (actor) => actor.label === cMember.label, deniedFor: refuseMembers,
    prepare: async (fixture, records) => ({ params: { commentId: await comment(fixture, records) }, body: { postId: records.post, body: text("edited reply") } }),
  }),
  row("/comments/[commentId]", "DELETE", "members", {
    tables: forumTables, allowedFor: (actor) => actor.label === cMember.label, deniedFor: refuseMembers,
    prepare: async (fixture, records) => ({ params: { commentId: await comment(fixture, records) } }),
  }),
  row("/likes", "POST", "members", { tables: forumTables, prepare: (_, records) => ({ body: { targetType: "post", targetId: records.post } }) }),
  row("/reports", "POST", "members", {
    tables: forumTables, prepare: async (fixture, records) => ({ body: { targetType: "post", targetId: await post(fixture, records, author), reason: "spam" } }),
  }),
  row("/harvest-reports", "POST", "members", {
    tables: [communityHarvestReports], prepare: async (fixture, records) => ({ body: { targetType: "post", targetId: await post(fixture, records, author), reason: "spam" } }),
  }),
  // Hosts moderate.
  row("/moderation", "POST", "hosts", {
    tables: moderationTables, deniedFor: rankRefusal("hosts"),
    prepare: async (fixture, records) => ({ body: { action: "pin", targetId: await post(fixture, records) } }),
  }),
  row("/moderation/held", "GET", "hosts"),
  row("/moderation/held", "POST", "hosts", {
    tables: moderationTables, deniedFor: refuseMembers, prepare: async (fixture, records) => {
      const id = await post(fixture, records);
      await fixture.admin.query("UPDATE community_posts SET held_at = now(), held_reason = 'first_post' WHERE id = $1", [id]);
      return { body: { targetType: "post", id, decision: "approve" } };
    },
  }),
  row("/moderation/history", "GET", "hosts"),
  row("/moderation/members", "GET", "hosts"),
  row("/moderation/members", "POST", "hosts", {
    tables: moderationTables, deniedFor: rankRefusal("hosts"), prepare: () => ({ body: { userId: cMember.user, action: "mute", days: 1 } }),
  }),
  row("/moderation/reports", "GET", "hosts"),
  row("/moderation/reports/[reportId]", "POST", "hosts", {
    tables: moderationTables, deniedFor: refuseMembers, prepare: async (fixture, records) => {
      const reported = await reportContent(fixture.db, cMember.user, slug, { targetType: "post", targetId: await post(fixture, records, author), reason: "spam" }) as { id: string };
      return { params: { reportId: String(reported.id) }, body: { decision: "keep" } };
    },
  }),
  row("/moderation/revisions", "GET", "hosts", { prepare: (_, records) => ({ query: new URLSearchParams({ targetType: "post", targetId: records.post }) }) }),
  row("/moderation/warnings", "POST", "hosts", {
    tables: moderationTables, deniedFor: rankRefusal("hosts"), prepare: () => ({ body: { userId: cMember.user, reason: "Synthetic matrix warning" } }),
  }),
  row("/moderation/appeals", "GET", "hosts"),
  row("/moderation/appeals", "POST", "hosts", {
    tables: moderationTables, deniedFor: refuseMembers, prepare: async ({ admin, people }, records) => {
      const banned = `matrix-banned-${randomUUID()}`;
      await admin.query("INSERT INTO users (id, name, email) VALUES ($1, $1, $1 || '@example.invalid')", [banned]);
      await admin.query("INSERT INTO community_memberships (tenant_id, community_id, user_id, role, status) VALUES ($1, $2, $3, 'member', 'banned')",
        [people.tenant, records.community, banned]);
      const { rows: [appeal] } = await admin.query(`INSERT INTO community_appeals (tenant_id, community_id, user_id, message) VALUES ($1, $2, $3, 'Synthetic appeal') RETURNING id`,
        [people.tenant, records.community, banned]);
      return { body: { appealId: String(appeal.id), decision: "decline" } };
    },
  }),
  row("/warnings/[warningId]", "POST", "members", {
    tables: moderationTables, allowedFor: (actor) => actor.label === cMember.label,
    prepare: async ({ db }) => {
      const warning = await warnMember(db, cModerator.user, slug, { userId: cMember.user, reason: "Synthetic matrix warning" }) as { id: string };
      return { params: { warningId: String(warning.id) } };
    },
  }),
  // Notifications and the welcome card are the member's own.
  row("/notifications", "GET", "chat"),
  row("/notifications/email", "PUT", "members", { prepare: () => ({ body: { frequency: "weekly" } }) }),
  row("/notifications/preferences", "PUT", "members", { prepare: () => ({ body: { replies: true, likes: true, announcements: true, muted: false } }) }),
  row("/notifications/read", "POST", "chat", { tables: [communityNotifications, communityMemberships], prepare: () => ({ body: { ids: null } }) }),
  row("/notifications/welcome/dismiss", "POST", "members"),
  row("/welcome", "GET", "members"),
  // Membership: joining, leaving, the member's own answers, presence and profile.
  // An open community: any signed-in person joins (an existing member is told so); a banned member receives the same 409 as a closed community.
  row("/join", "POST", "members", {
    tables: [communityMemberships, entitlements], allowedFor: () => true, statusFor: (actor) => actor.label === communityPeople.banned.label ? 409 : undefined,
    prepare: () => ({ body: { rulesVersion: 0, adult: true } }),
  }),
  // Support hosts follow the staff rule: the ministry admin (Communities access) is a host without being a community member.
  row("/chat/support", "GET", "members", { allowedFor: (actor) => inSet("members")(actor) || actor.label === "admin" }),
  row("/chat/support", "POST", "members", { tables: [communitySupportThreads, ...dmTables] }),
  row("/chat/support", "PATCH", "members", {
    allowedFor: (actor) => actor.label === "owner" || actor.label === "admin" || actor.label === cAdmin.label,
    deniedFor: refuseMembers, tables: [communityMemberships],
    prepare: () => ({ body: { action: "permission", userId: cModerator.user, enabled: false } }),
  }),
  row("/chat/support/[conversationId]/messages", "POST", "members", {
    allowedFor: (actor) => ["owner", "admin", cAdmin.label, cMember.label].includes(actor.label),
    tables: [communitySupportThreads, communityNotifications, ...dmTables],
    prepare: async ({ db }) => {
      const result = await openSupport(db, cMember.user, slug);
      const thread = result.thread as { id: string };
      return { params: { conversationId: thread.id }, body: { body: text("support message"), clientId: randomUUID() } };
    },
  }),
  row("/join-answers", "GET", "members"),
  row("/member-invite", "POST", "members", { tables: [communityMemberInviteLinks] }),
  row("/member-invite", "PUT", "members", { tables: [communityMemberInviteLinks] }),
  row("/member-invite", "PATCH", "members", {
    allowedFor: (actor) => actor.label === "owner" || actor.label === cAdmin.label,
    deniedFor: refuseMembers, tables: [communities, communityMemberInviteLinks], prepare: () => ({ body: { enabled: true } }),
  }),
  row("/leave", "POST", "members", {
    tables: [communityMemberships, communityExits, entitlements], allowedFor: (actor) => inSet("members")(actor),
    statusFor: (actor) => actor.label === "owner" ? 409 : undefined, prepare: () => ({ body: {} }),
  }),
  row("/presence", "GET", "members"),
  // Phones: the community search sheet reads only what the member can already read.
  row("/search", "GET", "members", { prepare: () => ({ query: new URLSearchParams({ q: "study" }) }) }),
  row("/presence", "POST", "members", { tables: [communityViewPresence], prepare: () => ({ body: {} }) }),
  row("/profile", "GET", "members"),
  row("/profile", "PUT", "members", {
    tables: [communityMemberProfiles], prepare: async (fixture, records, actor) => ({ body: { version: await profileVersion(fixture, records, actor), displayName: "Synthetic member" } }),
  }),
  row("/profile", "DELETE", "members", { tables: [communityMemberProfiles], prepare: async (fixture, records, actor) => ({ body: { version: await profileVersion(fixture, records, actor) } }) }),
  row("/profile/withdraw", "POST", "members", { tables: [communityMemberProfiles], prepare: async (fixture, records, actor) => ({ body: { version: await profileVersion(fixture, records, actor) } }) }),
  row("/members/[userId]", "GET", "members", { prepare: () => ({ params: { userId: author } }) }),
  row("/classroom", "GET", "members"),
  // Files: members upload attachments and read the community's files.
  row("/files", "POST", "members", { tables: [communityFiles], prepare: () => ({ body: { ...coverIntent } }) }),
  row("/files/[fileId]", "GET", "members", {
    status: 302, prepare: async ({ db, people }, records) => {
      const { createCommunityUpload, confirmCommunityUpload } = await import("@/server/community-files");
      const { eventStorage } = await import("./event-storage");
      const upload = await createCommunityUpload(db, eventStorage(), people.owner, slug, { ...coverIntent, kind: "cover" });
      await confirmCommunityUpload(db, eventStorage(), people.owner, slug, upload.file.id);
      await savePost(db, people.owner, slug, { categoryId: records.category, title: text("post"), body: doc(text("post body")), coverFileId: upload.file.id });
      return { params: { fileId: upload.file.id } };
    },
  }),
  row("/files/[fileId]/confirm", "POST", "members", {
    tables: [communityFiles], allowedFor: (actor) => actor.label === cMember.label, prepare: async ({ db }) => {
      const { createCommunityUpload } = await import("@/server/community-files");
      const { eventStorage } = await import("./event-storage");
      const upload = await createCommunityUpload(db, eventStorage(), cMember.user, slug, { ...coverIntent });
      return { params: { fileId: upload.file.id } };
    },
  }),
  // Events placed in the community: members read the replay, hosts save it.
  row("/events/[eventId]/replay", "GET", "members", { prepare: async (fixture, records) => ({ params: { eventId: await placedEvent(fixture, records) } }) }),
  row("/events/[eventId]/replay", "PUT", "liveStaff", {
    tables: [communityEventReplays], prepare: async (fixture, records) => ({
      params: { eventId: await placedEvent(fixture, records) }, body: { replay: { url: "https://video.example.invalid/replay", recap: "Synthetic recap" } },
    }),
  }),
  // Live events: the ministry's owners and admins run them; active members watch. The list answers everyone else with an empty list.
  { ...row("/live", "GET", "liveReaders"), allowedFor: () => true,
    verify: (body, _, actor) => { if (!inSet("liveReaders")(actor)) expect(JSON.parse(body)).toEqual([]); } } as MatrixCase<Records>,
  row("/live", "POST", "liveStaff", {
    tables: [communityLiveEvents], prepare: () => ({ body: { title: text("live"), videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", scheduledStart: at(5), version: 0 } }),
  }),
  row("/live/[eventId]", "GET", "liveReaders", { prepare: async (fixture) => ({ params: { eventId: (await liveEvent(fixture)).id } }) }),
  row("/live/[eventId]", "PUT", "liveStaff", {
    tables: [communityLiveEvents], prepare: async (fixture) => ({
      params: { eventId: (await liveEvent(fixture)).id },
      body: { title: text("renamed"), videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", scheduledStart: at(5), state: "scheduled", version: 1 },
    }),
  }),
  row("/live/[eventId]/cover", "GET", "liveReaders", {
    status: 302, prepare: async (fixture) => {
      const { id } = await liveEvent(fixture);
      const { createCommunityPictureUpload, confirmCommunityPictureUpload } = await import("@/server/community-pictures");
      const { eventStorage } = await import("./event-storage");
      const { db, people, admin } = fixture;
      const community = (await admin.query("select tenant_id, id from communities where slug = $1", [slug])).rows[0];
      const scope = { tenantId: community.tenant_id as string, communityId: community.id as string };
      const upload = await createCommunityPictureUpload(db, people.owner, scope, { ...coverIntent, kind: "cover" }, () => eventStorage());
      await confirmCommunityPictureUpload(db, people.owner, scope, upload.file.id, () => eventStorage());
      await admin.query("update community_live_events set cover_file_id = $2 where id = $1", [id, upload.file.id]);
      return { params: { eventId: id } };
    },
  }),
  row("/live/[eventId]/donation-link", "GET", "liveStaff", {
    prepare: async (fixture) => {
      const { id } = await liveEvent(fixture);
      const { liveDonationLink } = await import("@/server/community-live-donation");
      await liveDonationLink(fixture.db, fixture.people.owner, slug, id, { body: { url: "https://give.example.invalid/synthetic" } });
      return { params: { eventId: id } };
    },
  }),
  row("/live/[eventId]/donation-link", "PUT", "liveStaff", {
    tables: [communityLiveDonationLinks], prepare: async (fixture) => ({ params: { eventId: (await liveEvent(fixture)).id }, body: { url: "https://give.example.invalid/synthetic" } }),
  }),
  row("/live/[eventId]/heartbeat", "POST", "members", {
    tables: [communityLiveHeartbeats], prepare: async (fixture) => ({ params: { eventId: (await liveEvent(fixture, true)).id }, body: {} }),
  }),
  row("/live/[eventId]/notes", "GET", "members", { prepare: async (fixture, records) => ({ params: { eventId: await notesEvent(fixture, records, true) } }) }),
  row("/live/[eventId]/notes/manage", "GET", "liveStaff", { prepare: async (fixture, records) => ({ params: { eventId: await notesEvent(fixture, records) } }) }),
  row("/live/[eventId]/notes/manage", "POST", "liveStaff", {
    tables: [communityLiveNotes], prepare: async (fixture, records) => ({ params: { eventId: await notesEvent(fixture, records) }, body: { action: "publish" } }),
  }),
  // The person's own account pages: a banned member appeals their ban, and an applicant withdraws their application.
  row("/api/account/community-appeals", "POST", "members", {
    tables: [communityAppeals], allowedFor: (actor) => actor.label === communityPeople.banned.label,
    prepare: async ({ admin }, records) => {
      await admin.query("DELETE FROM community_appeals WHERE community_id = $1 AND user_id = $2", [records.community, communityPeople.banned.user]);
      return { body: { slug, message: "Synthetic matrix appeal" } };
    },
  }),
  row("/api/account/community-applications/[applicationId]", "PATCH", "members", {
    tables: [communityApplications, communityMemberships], allowedFor: (actor) => actor.label === communityPeople.applicant.label,
    prepare: async ({ admin, people }, records) => {
      await admin.query("DELETE FROM community_applications WHERE community_id = $1 AND user_id = $2", [records.community, communityPeople.applicant.user]);
      const { rows: [application] } = await admin.query(
        "INSERT INTO community_applications (tenant_id, community_id, user_id, questions_version, rules_version, adult_confirmed_at) VALUES ($1, $2, $3, 1, 1, now()) RETURNING id",
        [people.tenant, records.community, communityPeople.applicant.user]);
      return { params: { applicationId: String(application.id) }, body: { action: "withdraw" } };
    },
  }),
  row("/api/account/community-invites/[inviteId]", "DELETE", "members", {
    tables: [communityInvites], allowedFor: (actor) => actor.label === communityPeople.applicant.label,
    prepare: async ({ admin, people }, records) => {
      await admin.query("DELETE FROM community_invites WHERE community_id = $1", [records.community]);
      const { rows: [invite] } = await admin.query(
        `INSERT INTO community_invites (tenant_id, community_id, email_hash, email_hint, token_hash, expires_at)
         SELECT $1, $2, encode(sha256(convert_to(lower(btrim(email)), 'UTF8')), 'hex'), 'a***@example.org', encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), now() + interval '1 day'
         FROM users WHERE id = $3 RETURNING id`, [people.tenant, records.community, communityPeople.applicant.user]);
      return { params: { inviteId: String(invite.id) }, body: {} };
    },
  }),
];
