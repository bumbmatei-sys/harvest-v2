import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Church } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { MinistrySettingsForm } from "@/components/ministry-settings-form";
export default async function MinistrySettingsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const t = await getTranslations("AppWorkspacesSettingsPage");
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  // Owners and admins have all of this in the Settings pop-up's Ministry section. The pop-up offers that section to nobody else, so this page
  // stays for viewers, members and collaborators.
  if (workspace.role === "owner" || workspace.role === "admin") redirect(`/workspaces/${tenantId}/home?settings=ministry`);
  return <div className="space-y-6">
    <header className="space-y-1">
      <Church className="mb-3 size-5 text-muted-foreground" aria-hidden="true" />
      <h1 className="text-page-title font-semibold tracking-tight">{t("ministrySettings")}</h1>
      <p className="text-sm text-muted-foreground">{t("description")}</p>
    </header>
    <MinistrySettingsForm tenantId={tenantId} current={workspace.audience} timeZone={workspace.timeZone} writable={can(workspace.role, "settings:write")} />
  </div>;
}
