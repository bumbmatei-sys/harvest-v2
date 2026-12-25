import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { campaignFollowUpTeam, followUpContactNames, followUpTimeZone, followUpPlans, listFollowUpCases } from "@/server/follow-up-cases";
import { listAssignableMembers } from "@/server/follow-up-members";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { canManageFollowUp, canOpenFollowUp, parseQueueQuery, queueTabs, queueViews } from "@/lib/follow-up-ui";
import type { FollowUpPlanned } from "@/lib/follow-up-cases";
import { serverNow } from "@/server/event-page";
import { AccessState } from "@/components/access-state";
import { FollowUpQueue } from "@/components/connect-admin/follow-up-queue";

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
  const ask = (cursor?: string) => listFollowUpCases(db, session.user.id, tenantId, { state: query.state === "all" ? undefined : query.state, view: query.view, q: query.q, cursor, campaignId: query.campaign });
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
  const format = await getFormatter(), now = serverNow();
  const timeZone = await followUpTimeZone(db, session.user.id, tenantId);
  const names_ = new Map(members.map((member) => [member.id, member.name]));
  const who = (id: string | null) => id === null ? "" : id === session.user.id ? t("you") : names_.get(id) ?? t("anotherMember");
  // "2 hours ago" today, "Yesterday", then the day: how long someone has been waiting, or since their case last moved.
  const when = (at: Date) => now - at.getTime() < 60_000 ? t("justNow") : now - at.getTime() < 24 * 3_600_000 ? format.relativeTime(at, now) : format.dateTime(at, { month: "long", day: "numeric", timeZone });
  // "Call, Dec 28": a plain day, so it is printed as that day wherever the reader is.
  const planned = (plan: FollowUpPlanned | undefined) => [plan?.nextAction ? t(`plan.actions.${plan.nextAction}`) : "", plan?.dueOn ? format.dateTime(new Date(`${plan.dueOn}T12:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" }) : ""].filter(Boolean).join(", ");
  return <FollowUpQueue tenantId={tenantId} manage={manage} query={{ ...query, cursor: listing.cursor }} nextCursor={listing.page.nextCursor} hasCursor={listing.cursor !== undefined}
    views={manage ? [...queueViews] : ["done"]} states={queueTabs(workspace.role)}
    rows={listing.page.items.map((item) => ({ id: item.id, state: item.state, name: names.get(item.contactId) ?? null, who: who(item.assigneeId), when: when(item.assigneeId ? item.stateChangedAt : item.createdAt), planned: planned(plans.get(item.id)), asked: t("askedOn", { date: format.dateTime(item.createdAt, { month: "long", day: "numeric", timeZone }) }) }))} />;
}
