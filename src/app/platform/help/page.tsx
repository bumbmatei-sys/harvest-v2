import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StaffHelp } from "@/components/help/staff-help";
import { helpEnabled } from "@/server/help";
import { staffHelpPage } from "@/server/platform/staff-help-page";
import { staffMetadata } from "@/server/platform/staff-metadata";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(helpEnabled(), async () => (await getTranslations("StaffHelp"))("title")); }

// "Problems and ideas": Harvest staff only; everyone else gets the neutral 404. The routes check the role and the second check again.
export default async function StaffHelpPage() {
  const { publish } = await staffHelpPage("/platform/help");
  return <StaffHelp publish={publish} />;
}
