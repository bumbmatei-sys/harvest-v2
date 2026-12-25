import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { getWorkspace } from "@/server/workspaces";
import { getTranslations } from "next-intl/server";
import { AccessState } from "@/components/access-state";
import { ChurchRequests } from "@/components/inquiries/church-requests";
import { getDb } from "@/db/client";
import { uuidInput } from "@/lib/contact-input";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { churchInquiries } from "@/server/inquiries";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Requests"))("title") }; }

/** Contact and visit requests to this church, for its owners and admins while it is verified and listed. */
export default async function WorkspaceRequests({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!churchDirectoryListingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const allowed = await churchInquiries(getDb(), session.user.id, tenantId).then(() => true, (error: unknown) => { if (error instanceof AccessError) return false; throw error; });
  const t = await getTranslations("Requests");
  if (!allowed) {
    // Its own owner or admin is told what opens the page; everyone else gets the usual refusal.
    const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
    if (!workspace || (workspace.role !== "owner" && workspace.role !== "admin") || workspace.audience !== "church") return <AccessState />;
    return <div className="mx-auto w-full max-w-3xl space-y-4">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <EmptyState illustration="emptyCommunity" icon={MapPin} title={t("notListed")} headingLevel={2} action={<Button asChild className="min-h-11"><Link href={`/workspaces/${tenantId}/church-profile`}>{t("openProfile")}</Link></Button>} />
    </div>;
  }
  return <div className="mx-auto w-full max-w-3xl space-y-4">
    <h1 className="text-2xl font-semibold">{t("title")}</h1>
    <ChurchRequests base={`/api/workspaces/${tenantId}/inquiries`} />
  </div>;
}
