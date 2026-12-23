import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { WebsiteListPage } from "@/components/website/website-list-page";
import { uuidInput } from "@/lib/contact-input";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("WebsiteHub"))("title") }; }

// The Website tool's first screen on phones (founder's navigation reference). Where "Your page" is on, the list lives at Publish > Pages and this address
// leads there.
export default async function WebsitePage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tenantId } = await params;
  if (linkInBioEnabled() && uuidInput.safeParse(tenantId).success) {
    const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([key, value]) => typeof value === "string" ? [[key, value]] : [])).toString();
    redirect(`/workspaces/${tenantId}/pages${query ? `?${query}` : ""}`);
  }
  return <WebsiteListPage tenantId={tenantId} />;
}
