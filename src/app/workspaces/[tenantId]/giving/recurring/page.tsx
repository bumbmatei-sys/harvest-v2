import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { fundraisingEnabled } from "@/server/fundraising";
import { listGivingRecurrences } from "@/server/giving-recurrences";
import { givingNames, givingPeopleNames } from "@/server/giving-page-data";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { timeZoneOrDefault, zonedIsoDate } from "@/lib/time-zone";
import type { RecurrenceList } from "@/lib/manual-giving";
import { AccessState } from "@/components/access-state";
import { RecurringGivers } from "@/components/giving/recurring-givers";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("ManualGiving"))("recurring.title") }; }

// Operations > Giving > Recurring gifts: owners and admins who may read people (the server's recurring list needs both); others get the access state.
export default async function RecurringGiftsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "giving:record") || !can(workspace.role, "contacts:read")) return <AccessState />;
  const now = new Date();
  const list = await listGivingRecurrences(db, user, tenantId, now).catch(denied) as RecurrenceList | null;
  if (!list) return <AccessState />;
  const [people, names] = await Promise.all([givingPeopleNames(db, user, tenantId, list.schedules.flatMap((schedule) => schedule.contactId ? [schedule.contactId] : [])),
    givingNames(db, user, tenantId, workspace.role)]);
  return <RecurringGivers tenantId={tenantId} list={list} names={people} campaigns={names.campaignList} today={zonedIsoDate(now, timeZoneOrDefault(workspace.timeZone))} />;
}
