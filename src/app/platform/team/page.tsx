import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StaffTeam } from "@/components/platform/staff-team";
import { getDb } from "@/db/client";
import { appOriginIfConfigured } from "@/lib/site-address";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";
import { teamList } from "@/server/platform/team";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("StaffScreens.team"))("title")); }

export default async function StaffTeamPage() {
  const { user, run } = await staffPage("/platform/team", "team");
  const team = await run(() => teamList(getDb(), user));
  return <StaffTeam me={user} origin={appOriginIfConfigured() ?? ""} members={team.members} invitations={team.invitations} />;
}
