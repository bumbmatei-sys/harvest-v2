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
  // The query has one row for each currency; a person is shown once, with their amounts side by side and never added.
  const people = new Map<string, typeof list.givers>();
  for (const row of list.givers) {
    const person = row.key.slice(0, -row.currency.length - 1);
    people.set(person, [...(people.get(person) ?? []), row]);
  }
  const givers: GiverItem[] = [...people].map(([key, rows]) => {
    const gifts = rows.reduce((sum, row) => sum + row.gifts, 0), lastOn = rows.map((row) => row.lastOn).sort().at(-1)!;
    const recurring = rows.some((row) => row.recurring), first = rows.every((row) => row.firstOn >= `${year}-01-01`);
    return { key, contactId: rows[0]!.contactId, name: rows[0]!.name, amounts: [...rows].sort((x, y) => list.currencies.indexOf(x.currency) - list.currencies.indexOf(y.currency)).map(({ currency, cents }) => ({ currency, cents })), recurring, first,
      about: recurring ? t(rows.some((row) => row.monthly) ? "everyMonth" : "recurring") : first && gifts === 1 ? t("firstGift", { date: day(lastOn) }) : t("gifts", { count: gifts, date: day(lastOn) }) };
  });
  return <GiversScreen tenantId={tenantId} year={year} givers={givers} canRecord={can(workspace.role, "giving:record")} />;
}
