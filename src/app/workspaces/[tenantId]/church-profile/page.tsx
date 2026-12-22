import Link from "next/link";
import { Inbox } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { readMinistryProfile } from "@/server/ministry-profile";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { ministryPageManage, type MinistryPageRead } from "@/lib/ministry-page";
import { AccessState } from "@/components/access-state";
import { Button } from "@/components/ui/button";
import { churchDirectoryListingEnabled, readChurchListing } from "@/server/church-directory";
import { churchInquiries } from "@/server/inquiries";
import { ChurchListingCard } from "@/components/churches/church-listing-card";
import { MinistryPageEditor } from "@/components/ministry-page/ministry-page-editor";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("MinistryPage"))("title") }; }

// Ministry > Ministry page: owners and admins only, the same rule as the profile API (a collaborator or member gets the access state).
export default async function MinistryPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, ministryPageManage)) return <AccessState />;
  const initial = await readMinistryProfile(db, user, tenantId).catch(denied) as MinistryPageRead | null;
  if (!initial || !("settings" in initial)) return <AccessState />;
  // The way to the contact and visit requests, only for a church that is verified and listed (the database decides).
  const requests = churchDirectoryListingEnabled() && await churchInquiries(db, user, tenantId).then((found) => found.items.filter((item) => item.status === "sent").length, denied);
  const owner = workspace.role === "owner";
  const listing = workspace.audience === "church" && churchDirectoryListingEnabled() ? await readChurchListing(db, user, tenantId) : null;
  const editor = <MinistryPageEditor tenantId={tenantId} initial={initial} owner={owner} directory={listing && <ChurchListingCard tenantId={tenantId} initial={listing} owner={owner} />} />;
  if (requests === false || requests === null) return editor;
  const t = await getTranslations("Requests");
  return <>
    <div className="mb-4 flex justify-end"><Button asChild variant="outline" className="min-h-11"><Link href={`/workspaces/${tenantId}/church-profile/requests`} prefetch={false} data-requests-link=""><Inbox aria-hidden="true" />{requests > 0 ? t("waiting", { count: requests }) : t("title")}</Link></Button></div>
    {editor}
  </>;
}
