import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { GiversScreen, type GiverItem } from "@/components/giving/givers-screen";
import { uuidInput } from "@/lib/contact-input";
import { printableDay } from "@/lib/calendar-day";
import { fundraisingEnabled } from "@/server/fundraising";
import { listGivers } from "@/server/giving-people";
import { serverNow } from "@/server/event-page";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { getWorkspace } from "@/server/workspaces";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("GivingPeople.givers");
  return { title: t("title") };
}

/** This year's givers: whoever may read givers today (owners and admins); everyone else gets the access state. Off where fundraising is off. */
export default async function GiversPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "giving:read_donors")) return <AccessState />;
  const year = new Date(serverNow()).getUTCFullYear();
  const list = await listGivers(db, user, tenantId, year).catch(denied);
  if (!list) return <AccessState />;
  const t = await getTranslations("GivingPeople.givers"), format = await getFormatter();
  const day = (value: string) => format.dateTime(printableDay(value), { month: "long", day: "numeric" });
  const givers: GiverItem[] = list.givers.map((giver) => {
    const first = giver.firstOn >= `${year}-01-01`;
    return { key: giver.key, contactId: giver.contactId, name: giver.name, currency: giver.currency, cents: giver.cents, recurring: giver.recurring, first,
      about: giver.recurring ? t(giver.monthly ? "everyMonth" : "recurring") : first && giver.gifts === 1 ? t("firstGift", { date: day(giver.lastOn) }) : t("gifts", { count: giver.gifts, date: day(giver.lastOn) }) };
  });
  return <GiversScreen tenantId={tenantId} year={year} givers={givers} />;
}
