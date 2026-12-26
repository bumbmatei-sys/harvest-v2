import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { StaffHistory } from "@/components/platform/staff-history";
import { StaffTitle } from "@/components/platform/staff-side-frame";
import { getDb } from "@/db/client";
import { staffHistory } from "@/server/platform/screens";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("StaffScreens.history"))("title")); }

export default async function StaffHistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, run } = await staffPage("/platform/history", "publish");
  const params = await searchParams;
  const actor = typeof params.actor === "string" && params.actor.length <= 200 ? params.actor : null;
  const before = typeof params.before === "string" && !Number.isNaN(Date.parse(params.before)) ? new Date(params.before).toISOString() : null;
  const [entries, t] = await Promise.all([run(() => staffHistory(getDb(), user, { before, actor })), getTranslations("StaffScreens.history")]);
  const older = new URLSearchParams({ ...(actor ? { actor } : {}), before: entries.at(-1)?.at ?? "" });
  return <div className="space-y-4 lg:mx-auto lg:w-full lg:max-w-2xl">
    <StaffTitle title={t("title")} />
    {entries.length === 0 ? <p className="py-8 text-center text-muted-foreground">{t("empty")}</p> : <StaffHistory entries={entries} />}
    {entries.length === 50 && <Link href={`/platform/history?${older}`} prefetch={false} className="mx-auto grid min-h-11 w-fit place-items-center rounded-full bg-card px-5 text-[15px] font-medium shadow-soft">{t("older")}</Link>}
  </div>;
}
