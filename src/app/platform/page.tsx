import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { staffMenu } from "@/server/platform/staff-menu";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("PlatformHome"))("title")); }

// The way into the staff pages: the first one of the side menu. Harvest staff only; everyone else gets the neutral 404.
export default async function PlatformHomePage() {
  const { role } = await staffPage("/platform");
  const [first] = await staffMenu(role);
  if (!first) notFound();
  redirect(first.href);
}
