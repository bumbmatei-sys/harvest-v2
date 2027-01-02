import { Suspense, type ReactNode } from "react";
import { headers } from "next/headers";
import { getDb } from "@/db/client";
import type { InboxPage } from "@/lib/social/inbox";
import { pageSession } from "@/server/page-session";
import { narrowScreen } from "@/server/reader-zone";
import { getWorkspace } from "@/server/workspaces";
import { requireSocialScreens } from "@/server/social-publish-gate";
import { SOCIAL_HUMAN_REPLY_ENABLED } from "@/server/social/inbox-reply";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { harvestConversations } from "@/server/harvest-inbox";
import { AccessState } from "@/components/access-state";
import { Inbox } from "@/components/social/inbox/inbox";
import { firstList } from "./first-list";

type Props = { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string; item?: string }> };

/** The screen with its first list, once that is read. */
async function Listed({ list, screen }: { list: Promise<InboxPage | null>; screen: (first: InboxPage | null) => ReactNode }) {
  return screen(await list);
}

// Social Inbox screen. 404 before any session work while the non-production gate is closed; owner and admin only (neutral answer for everyone else);
// the data comes from the Inbox routes, and a phone's first list is streamed with it (first-list.ts): its scripts are what it waits for. Sending replies is a hard-off constant: the screen reads it here and never decides it.
export default async function InboxPage({ params, searchParams }: Props) {
  requireSocialScreens();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "social:inbox")) return <AccessState />;
  const query = await searchParams, view = query.view === "settings" ? "settings" : "inbox";
  const harvest = can(workspace.role, "communities:read") ? await harvestConversations(getDb(), session.user.id, tenantId).catch(() => null) : null;
  const screen = (first: InboxPage | null) => <Inbox first={first} tenantId={tenantId} canLink={can(workspace.role, "contacts:read")} canProject={can(workspace.role, "campaigns:read")} canTask={can(workspace.role, "tasks:write")} canSaved={can(workspace.role, "social:saved_replies")} me={session.user.id} sendEnabled={SOCIAL_HUMAN_REPLY_ENABLED} harvest={harvest} view={view} />;
  // Only for a phone that opens this address: a move inside the app opens at once and reads its list itself, as before.
  // Through the app's service worker an opened address arrives as "navigate" with no "document"; the app's own moves are neither.
  const sent = await headers(), byAddress = sent.get("sec-fetch-dest") === "document" || sent.get("sec-fetch-mode") === "navigate";
  const opened = view === "inbox" && !query.item && byAddress && await narrowScreen();
  if (!opened) return screen(null);
  // The screen goes out at once and the list follows in the same answer, so a slow account holds nothing back.
  return <Suspense fallback={screen(null)}><Listed list={firstList(session.user.id, tenantId)} screen={screen} /></Suspense>;
}
