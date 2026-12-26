import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StaffPublished } from "@/components/help/staff-published";
import { helpEnabled } from "@/server/help";
import { staffHelpPage } from "@/server/platform/staff-help-page";
import { staffMetadata } from "@/server/platform/staff-metadata";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(helpEnabled(), async () => (await getTranslations("Help"))("whatsNew")); }

// Harvest staff only; everyone else gets the neutral 404. Only staff who may publish can add or change anything.
export default async function StaffNewsPage() {
  const { publish } = await staffHelpPage("/platform/help/news");
  return <StaffPublished kind="news" publish={publish} />;
}
