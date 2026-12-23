import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { readMinistryProfile } from "@/server/ministry-profile";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { ministryPageManage, type MinistryPageRead } from "@/lib/ministry-page";
import { AccessState } from "@/components/access-state";
import { churchDirectoryListingEnabled, readChurchListing } from "@/server/church-directory";
import { supportEmail } from "@/lib/support";
import { ChurchListingCard } from "@/components/churches/church-listing-card";
import { MinistryPageEditor } from "@/components/ministry-page/ministry-page-editor";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("MinistryPage"))("title") }; }

// Ministry > Ministry page: owners and admins only, the same rule as the profile API (a collaborator or member gets the access state).
export default async function MinistryPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  // Where "Your page" is on it is the one editor; old links land there.
  if (linkInBioEnabled()) redirect(`/workspaces/${tenantId}/link-in-bio`);
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, ministryPageManage)) return <AccessState />;
  const initial = await readMinistryProfile(db, user, tenantId).catch(denied) as MinistryPageRead | null;
  if (!initial || !("settings" in initial)) return <AccessState />;
  const owner = workspace.role === "owner";
  const listing = workspace.audience === "church" && churchDirectoryListingEnabled() ? await readChurchListing(db, user, tenantId) : null;
  return <MinistryPageEditor tenantId={tenantId} initial={initial} owner={owner} directory={listing && <ChurchListingCard tenantId={tenantId} initial={listing} owner={owner} help={supportEmail()} />} />;
}
