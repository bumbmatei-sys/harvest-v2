import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { PledgesScreen, type PledgeItem } from "@/components/giving/pledges-screen";
import { uuidInput } from "@/lib/contact-input";
import { printableDay } from "@/lib/calendar-day";
import { fundraisingEnabled, listFundraising } from "@/server/fundraising";
import { listMinistryPledges } from "@/server/giving-people";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { getWorkspace } from "@/server/workspaces";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("GivingPeople.pledges");
  return { title: t("title") };
}

/** Pledges of every fundraiser: whoever may read givers today (owners and admins); everyone else gets the access state. Off where fundraising is off. */
export default async function PledgesPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "giving:read_donors")) return <AccessState />;
  const list = await listMinistryPledges(db, user, tenantId).catch(denied);
  if (!list) return <AccessState />;
  const fundraisers = can(workspace.role, "fundraising:read") ? await listFundraising(db, user, tenantId).catch(denied) ?? [] : [];
  const format = await getFormatter();
  const pledges: PledgeItem[] = list.pledges.map(({ expectedOn, ...pledge }) => ({ ...pledge,
    due: expectedOn ? format.dateTime(printableDay(expectedOn), { timeZone: "UTC", month: "long", day: "numeric", ...(expectedOn.slice(0, 4) === list.today.slice(0, 4) ? {} : { year: "numeric" as const }) }) : null,
    lateDays: expectedOn && expectedOn < list.today ? Math.round((Date.parse(list.today) - Date.parse(expectedOn)) / 86_400_000) : 0 }));
  return <PledgesScreen tenantId={tenantId} pledges={pledges} canRecord={can(workspace.role, "giving:record")} canCreate={can(workspace.role, "fundraising:manage")} currencies={list.currencies}
    fundraisers={fundraisers.filter((row) => row.status === "draft" || row.status === "published").map((row) => ({ id: row.id, title: row.title }))} />;
}
