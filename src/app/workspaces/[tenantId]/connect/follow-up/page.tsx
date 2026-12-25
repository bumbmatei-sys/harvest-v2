import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { campaignFollowUpTeam, followUpContactNames, followUpPlans, listFollowUpCases } from "@/server/follow-up-cases";
import { listAssignableMembers } from "@/server/follow-up-members";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { canManageFollowUp, canOpenFollowUp, parseQueueQuery, queueTabs } from "@/lib/follow-up-ui";
import { AccessState } from "@/components/access-state";
import { FollowUpOpenButton } from "@/components/connect-admin/follow-up-open-button";
import { FollowUpQueue } from "@/components/connect-admin/follow-up-queue";
import { HeaderMore } from "@/components/phone-nav/header-more";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("FollowUp");
  return { title: t("pageTitle") };
}

/**
 * Follow-up queue. Owners and admins see every case; an assigned member sees only their own open cases (the database policy decides, not this
 * page); viewers see no queue at all. This screen only presents what the case API returns: ids, states and timestamps.
 */
export default async function FollowUpPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getTranslations("FollowUp");
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb();
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !canOpenFollowUp(workspace.role)) return <AccessState />;
  const query = parseQueueQuery(await searchParams, workspace.role);
  const ask = (cursor?: string) => listFollowUpCases(db, session.user.id, tenantId, { state: query.state === "all" ? undefined : query.state, cursor, campaignId: query.campaign });
  const listing = await ask(query.cursor).then((page) => ({ page, cursor: query.cursor }), (error: unknown) => {
    if (error instanceof ZodError) return ask().then((page) => ({ page, cursor: undefined })); // a malformed cursor starts over
    throw error;
  }).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!listing) return <AccessState />;
  const allMembers = await listAssignableMembers(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; });
  // CW-11: when one campaign is shown, its follow-up team is listed first so they are suggested first when assigning.
  const team = query.campaign ? await campaignFollowUpTeam(db, session.user.id, tenantId, query.campaign).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; }) : [];
  const members = [...allMembers.filter((member) => team.includes(member.id)), ...allMembers.filter((member) => !team.includes(member.id))];
  const manage = canManageFollowUp(workspace.role);
  const names = await followUpContactNames(db, session.user.id, tenantId, listing.page.items.map((item) => item.contactId));
  const plans = await followUpPlans(db, session.user.id, tenantId, listing.page.items.map((item) => item.id));
  // Phone list (founder, 5 Dec 2026): no search here, so with the unified menu ••• (holding the add) sits in the top header beside the bell; otherwise the add button is over the state chips. Desktop is unchanged.
  return <PhoneListHead className="space-y-4">
    <div {...phoneListFlat} className="flex flex-wrap items-end justify-between gap-3">
      <div {...phoneListFlat}>
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1></div>
      {manage && <div {...phoneListSlot("header-actions")} data-list-actions className="flex shrink-0 items-center"><span className="phone-list:hidden"><FollowUpOpenButton tenantId={tenantId} /></span>
        <span className="hidden phone-list:inline-flex"><FollowUpOpenButton tenantId={tenantId} round /></span><HeaderMore title={t("title")} /></div>}
    </div>
    <FollowUpQueue tenantId={tenantId} currentUserId={session.user.id} members={members} manage={manage} tabs={queueTabs(workspace.role)} state={query.state} campaign={query.campaign}
      nextCursor={listing.page.nextCursor} hasCursor={listing.cursor !== undefined}
      rows={listing.page.items.map((item) => ({ id: item.id, state: item.state, contactId: item.contactId, assigneeId: item.assigneeId, stateChangedAt: item.stateChangedAt.toISOString(), name: names.get(item.contactId), ...plans.get(item.id) }))} />
  </PhoneListHead>;
}
