import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StaffMinistries } from "@/components/platform/staff-ministries";
import { StaffTitle } from "@/components/platform/staff-side-frame";
import { getDb } from "@/db/client";
import { ministryFilters, ministryList, type MinistryFilter } from "@/server/platform/screens";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("StaffScreens.ministries"))("title")); }

export default async function StaffMinistriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, run } = await staffPage("/platform/ministries");
  const params = await searchParams;
  const filter: MinistryFilter = ministryFilters.find((value) => value === params.filter) ?? "all";
  const page = Math.min(Math.max(Number(params.page) || 1, 1), 2000);
  const [list, t] = await Promise.all([run(() => ministryList(getDb(), user, { filter, offset: (page - 1) * 50 })), getTranslations("StaffScreens.ministries")]);
  return <>
    <StaffTitle title={t("title")} />
    <StaffMinistries filter={filter} page={page} list={list} />
  </>;
}
