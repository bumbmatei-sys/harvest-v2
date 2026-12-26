import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { fundraisingEnabled } from "@/server/fundraising";
import { yearlyGivingStatement } from "@/server/giving-receipts";
import { givingNames } from "@/server/giving-page-data";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import type { GivingStatement } from "@/lib/manual-giving";
import { AccessState } from "@/components/access-state";
import { ReceiptDocument } from "@/components/giving/receipt-document";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("ManualGiving"))("donor.statement") }; }

// A person's yearly giving statement (owners and admins who may read people): one numbered statement per currency with every gift and correction of
// that calendar year. 404 when the person has no gift that year or is not this ministry's.
export default async function GivingStatementPage({ params }: { params: Promise<{ tenantId: string; contactId: string; year: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId, contactId, year } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(contactId).success || !/^\d{4}$/.test(year)) notFound();
  const db = getDb(), user = session.user.id, t = await getTranslations("ManualGiving");
  const workspace = await getWorkspace(db, user, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "giving:read_donors") || !can(workspace.role, "contacts:read")) return <AccessState />;
  const statement = await yearlyGivingStatement(db, user, tenantId, contactId, year).catch((error: unknown) => { if (error instanceof AccessError) return error; throw error; });
  if (statement instanceof AccessError) { if (statement.status === 404) notFound(); return <AccessState />; }
  const document = statement as GivingStatement;
  const names = await givingNames(db, user, tenantId, workspace.role);
  return <ReceiptDocument kind="statement" title={String(document.year)} date={null} ministry={document.ministry} donorName={document.donorName} message={document.message} footer={document.footer}
    sections={document.statements.map((section) => ({ number: section.number, currency: section.currency, totalCents: section.amountCents, entries: section.entries, giftCount: section.giftCount, refunds: section.refunds, refundedLater: section.refundedLater }))}
    names={{ campaigns: names.campaigns, fundraising: names.fundraising }}
    pdfHref={`/api/workspaces/${tenantId}/giving/donors/${contactId}/statements/${document.year}?format=pdf`}
    back={{ href: `/workspaces/${tenantId}/crm/people/${contactId}`, label: t("receipt.backToPerson") }} footerHref={`/workspaces/${tenantId}/giving/receipt-settings`} />;
}
