import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { fundraisingEnabled } from "@/server/fundraising";
import { listGivingStatementRows } from "@/server/giving-statements";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import type { StatementPage } from "@/lib/manual-giving";
import { AccessState } from "@/components/access-state";
import { StatementImport } from "@/components/giving/statement-import";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("ManualGiving"))("import.title") }; }

// Operations > Giving > Import statement: owners and admins (giving:record). Rows staged by an earlier upload open on the Review step.
export default async function StatementImportPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "giving:record")) return <AccessState />;
  const initial = await listGivingStatementRows(db, user, tenantId, 1).catch(denied) as StatementPage | null;
  if (!initial) return <AccessState />;
  return <StatementImport tenantId={tenantId} initial={initial} />;
}
