import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { ServicesHome } from "@/components/services/services-home";
import { uuidInput } from "@/lib/contact-input";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { listServices } from "@/server/services";
import { getWorkspace } from "@/server/workspaces";
import { pageTitle } from "@/lib/page-title";

export async function generateMetadata() { return { title: await pageTitle("services") }; }

// Service planning (U03-15): for whoever manages volunteers.
export default async function ServicesPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const [workspace, list] = await Promise.all([getWorkspace(getDb(), session.user.id, tenantId).catch(denied), listServices(getDb(), session.user.id, tenantId).catch(denied)]);
  if (!workspace || !list) return <AccessState />;
  return <ServicesHome tenantId={tenantId} ministry={workspace.name} list={list} />;
}
