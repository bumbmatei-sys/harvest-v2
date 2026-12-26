/** Derived from Shadcn UI Kit item chat-ui4 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6). Visual reference only; local changes: docs/ui-sources.md. */
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { followUpPlans, followUpTimeZone, getFollowUpCase } from "@/server/follow-up-cases";
import { followUpOffers } from "@/server/follow-up-offers";
import { listAssignableMembers } from "@/server/follow-up-members";
import { getContact } from "@/server/contacts";
import { AccessError } from "@/server/permissions";
import { syntheticReferralsEnabled } from "@/server/church-referral-mode";
import { can } from "@/lib/permissions";
import { uuidInput } from "@/lib/contact-input";
import { consentControls } from "@/lib/consent-controls";
import { canOpenFollowUp, caseActions, caseEvents, caseStep } from "@/lib/follow-up-ui";
import { FollowUpCaseView } from "@/components/connect-admin/follow-up-case-view";
import { AccessState } from "@/components/access-state";
import { EmptyState } from "@/components/empty-state";
import { FollowUpConsent } from "@/components/connect-admin/follow-up-consent";
import { FollowUpTimeline } from "@/components/connect-admin/follow-up-timeline";
import { Button } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("FollowUp");
  return { title: t("caseTitle") };
}

/**
 * One follow-up case. The case holds no name or contact detail, so the person is reached through the CRM link, which applies CRM
 * permissions itself. Controls are shown by role and state (see caseActions); the server remains the enforcement.
 */
export default async function FollowUpCasePage({ params }: { params: Promise<{ tenantId: string; caseId: string }> }) {
  const t = await getTranslations("FollowUp");
  const format = await getFormatter();
  const session = await pageSession(), { tenantId, caseId } = await params;
  const back = `/workspaces/${tenantId}/connect/follow-up`;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(caseId).success) return <AccessState />;
  const db = getDb();
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !canOpenFollowUp(workspace.role)) return <AccessState />;
  const found = await getFollowUpCase(db, session.user.id, tenantId, caseId).then((item) => ({ item }), (error: unknown) => { if (error instanceof AccessError) return { status: error.status }; throw error; });
  if ("status" in found) {
    return <EmptyState solid illustration={found.status === 404 ? "notFound" : "noAccess"} title={t(found.status === 404 ? "caseNotFound" : "caseDenied")} headingLevel={2}
      action={<Button asChild variant="outline" size="responsive"><Link href={back}>{t("backToQueue")}</Link></Button>} />;
  }
  const { item } = found;
  const planned = (await followUpPlans(db, session.user.id, tenantId, [item.id])).get(item.id) ?? { dueOn: null, nextAction: null };
  const assignedToViewer = item.assigneeId === session.user.id;
  // Refused to anyone who may not act on this case's person; the card is then left out.
  const asked = await followUpOffers(db, session.user.id, tenantId, item.id).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const actions = caseActions(workspace.role, item.state, assignedToViewer), controls = consentControls(workspace.role);
  const members = await listAssignableMembers(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; });
  // Only the follow-up consent rows are read; the contact's name and details are never shown here (the CRM page owns that, with its own permissions).
  const person = await getContact(db, session.user.id, tenantId, item.contactId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const consent = person && person.effectiveConsents.filter((event) => event.purpose === "outreach_follow_up")
    .map((event) => ({ channel: event.channel, status: event.status, occurredAt: event.occurredAt, source: event.source }));
  const timeZone = await followUpTimeZone(db, session.user.id, tenantId);
  const assigneeName = item.assigneeId === null ? null : assignedToViewer ? t("you") : members.find((member) => member.id === item.assigneeId)?.name ?? t("anotherMember");
  // The person is named for whoever may open the contact; anyone else reads "Follow-up request".
  const name = person?.name ?? null;
  // Owners and admins, or the person it is assigned to, while the case is open.
  const canPlan = !["closed", "withdrawn"].includes(item.state) && (workspace.role === "owner" || workspace.role === "admin" || assignedToViewer);
  const planned_ = [planned.nextAction ? t(`plan.actions.${planned.nextAction}`) : "", planned.dueOn ? format.dateTime(new Date(`${planned.dueOn}T12:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" }) : ""].filter(Boolean).join(", ");
  const permissions = consent && consent.filter((event) => event.status === "granted").map((event) => ({ channel: event.channel, since: format.dateTime(event.occurredAt, { month: "long", day: "numeric", timeZone }) }));
  // The computer's list names each way of reaching someone and what was said about it; only recorded choices count.
  const channels = consent && (["email", "sms", "social"] as const).flatMap((channel) => {
    const event = consent.find((item) => item.channel === channel);
    if (!event && channel === "social") return [];
    return [{ channel, status: event?.status === "granted" ? "allowed" as const : event?.status === "withdrawn" ? "notAllowed" as const : "notAsked" as const,
      since: event && event.status !== "unknown" ? format.dateTime(event.occurredAt, { month: "long", day: "numeric", timeZone }) : null }];
  });
  return <FollowUpCaseView tenantId={tenantId} caseId={item.id} version={item.version} state={item.state} step={caseStep(item.state)} name={name} personHref={person ? `/workspaces/${tenantId}/crm/people/${item.contactId}` : null}
    asked={t("askedOn", { date: format.dateTime(item.createdAt, { month: "long", day: "numeric", timeZone }) })} assigneeId={item.assigneeId} assigneeName={assigneeName} currentUserId={session.user.id} members={members} actions={actions}
    planned={planned} plannedText={planned_} canPlan={canPlan} offers={asked} permissions={permissions ?? null} channels={channels ?? null}
    canTask={can(workspace.role, "tasks:write")} canRefer={syntheticReferralsEnabled() && can(workspace.role, "followup:work")}>{{
      consent: consent ? <FollowUpConsent tenantId={tenantId} contactId={item.contactId} events={consent} canGrant={controls.canGrant} canWithdraw={controls.canWithdraw} /> : null,
      timeline: <FollowUpTimeline events={caseEvents(item)} assignee={assigneeName} timeZone={timeZone} />,
    }}</FollowUpCaseView>;
}
