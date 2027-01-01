import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("PlatformHome"))("title")); }

// The way into the staff pages: the team's Home. Harvest staff only; everyone else gets the neutral 404.
export default async function PlatformHomePage() {
  await staffPage("/platform");
  redirect("/platform/home");
}
