import { notFound } from "next/navigation";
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
  if (!allowed) return <AccessState />;
  const t = await getTranslations("Requests");
  return <div className="mx-auto w-full max-w-3xl space-y-4">
    <h1 className="text-2xl font-semibold">{t("title")}</h1>
    <ChurchRequests base={`/api/workspaces/${tenantId}/inquiries`} />
  </div>;
}
