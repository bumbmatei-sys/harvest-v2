import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { fundraisingEnabled } from "@/server/fundraising";
import { giftReceipt } from "@/server/giving-receipts";
import { givingNames } from "@/server/giving-page-data";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import type { GiftReceipt } from "@/lib/manual-giving";
import { AccessState } from "@/components/access-state";
import { NextStep } from "@/components/next-step/next-step";
import { withFrom } from "@/lib/next-step";
import { ReceiptDocument } from "@/components/giving/receipt-document";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("ManualGiving"))("receipt.title") }; }

// A printable receipt for one gift (owners and admins, giving:read_donors). Opening it gives the gift its receipt number once; a reopened
// receipt keeps that number. 404 for a gift that is not this ministry's or is a correction.
export default async function GiftReceiptPage({ params }: { params: Promise<{ tenantId: string; entryId: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId, entryId } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(entryId).success) notFound();
  const db = getDb(), user = session.user.id, t = await getTranslations("ManualGiving");
  const workspace = await getWorkspace(db, user, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "giving:read_donors")) return <AccessState />;
  const receipt = await giftReceipt(db, user, tenantId, entryId).catch((error: unknown) => { if (error instanceof AccessError) return error; throw error; });
  if (receipt instanceof AccessError) { if (receipt.status === 404) notFound(); return <AccessState />; }
  const { gift, number, ...rest } = receipt as GiftReceipt;
  const names = await givingNames(db, user, tenantId, workspace.role);
  const { donorId } = receipt as GiftReceipt, donor = donorId && rest.donorName ? { id: donorId, label: rest.donorName } : null;
  const thanks = (await getTranslations("NextStep"))("what.thankYou");
  return <ReceiptDocument extra={donor && <NextStep tenantId={tenantId} actions={[
    ...can(workspace.role, "tasks:write") ? [{ label: "thankYou" as const, kind: "followUp" as const, person: donor, how: "message" as const, what: thanks }] : [],
    { label: "openDonor", kind: "person", href: withFrom(`/workspaces/${tenantId}/crm/people/${donor.id}`, `/workspaces/${tenantId}/giving/gifts/${entryId}/receipt`) },
  ]} />} kind="receipt" title={number} date={gift.date} ministry={rest.ministry} donorName={rest.donorName} message={rest.message} footer={rest.footer}
    sections={[{ number, currency: gift.currency, totalCents: gift.amountCents, entries: [gift] }]} names={{ campaigns: names.campaigns, fundraising: names.fundraising }}
    pdfHref={`/api/workspaces/${tenantId}/giving/gifts/${entryId}/receipt?format=pdf`} back={{ href: `/workspaces/${tenantId}/giving/gifts`, label: t("receipt.backToGifts") }}
    footerHref={`/workspaces/${tenantId}/giving/receipt-settings`} />;
}
