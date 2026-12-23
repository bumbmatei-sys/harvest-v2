import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { WebsiteListPage } from "@/components/website/website-list-page";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("PublishPages"))("title") }; }

// Publish > Pages (U05-06), and the phone's Website tool: one list, one source.
export default async function PublishPagesPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!linkInBioEnabled()) notFound();
  return <WebsiteListPage tenantId={(await params).tenantId} />;
}
