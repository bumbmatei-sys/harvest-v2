import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StaffHelp } from "@/components/help/staff-help";
import { StaffSideFrame } from "@/components/platform/staff-side-frame";
import { helpEnabled } from "@/server/help";
import { staffHelpPage } from "@/server/platform/staff-help-page";
import { staffMetadata } from "@/server/platform/staff-metadata";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(helpEnabled(), async () => (await getTranslations("StaffHelp"))("title")); }

// "Problems and ideas": Harvest staff only; everyone else gets the neutral 404. The routes check the role and a fresh sign-in again.
export default async function StaffHelpPage() {
  const { publish, frame } = await staffHelpPage();
  return <StaffSideFrame {...frame} active="help"><StaffHelp publish={publish} /></StaffSideFrame>;
}
