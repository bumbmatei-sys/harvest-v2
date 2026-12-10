import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { HandCoins } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { fundraisingEnabled } from "@/server/fundraising";
import { readReceiptFooter } from "@/server/giving-receipts";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { SettingsSection } from "@/components/settings/settings-section";
import { ReceiptFooterForm } from "@/components/giving/receipt-footer-form";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("ManualGiving"))("settings.title") }; }

// Operations > Giving > Receipts: the footer every gift receipt and yearly statement shows. Owners and admins (giving:record saves it).
export default async function ReceiptSettingsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "giving:record")) return <AccessState />;
  const settings = await readReceiptFooter(db, user, tenantId).catch(denied);
  if (!settings) return <AccessState />;
  const t = await getTranslations("ManualGiving"), g = await getTranslations("ComponentsAppShell");
  return <div className="space-y-4">
    <div><div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground max-lg:hidden"><HandCoins className="size-3.5" aria-hidden="true" />{g("giving")}</div>
      <h1 className="text-page-title font-semibold tracking-tight">{t("settings.title")}</h1></div>
    <SettingsSection id="receipt-footer" title={t("settings.footer")} description={t("settings.sectionDescription")}>
      <ReceiptFooterForm tenantId={tenantId} footer={settings.footer} />
    </SettingsSection>
  </div>;
}
