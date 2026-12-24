import { isHomePinned } from "@/server/home-pins";
import { appOrigin } from "@/lib/site-address";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { noteRecentOpen } from "@/server/recent-open";
import { getWorkspace } from "@/server/workspaces";
import { getCrmForm } from "@/server/crm-forms";
import { assignableMembers, destinationOptions } from "@/server/crm-form-options";
import { syntheticCrmFormsKey } from "@/server/crm-form-mode";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { FormEditor } from "@/components/crm/forms/form-editor";
import { Alert, AlertDescription } from "@/components/ui/alert";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("CrmForms");
  return { title: t("pageTitle") };
}

export default async function FormEditorPage({ params }: { params: Promise<{ tenantId: string; formId: string }> }) {
  const t = await getTranslations("CrmForms");
  const session = await pageSession(), { tenantId, formId } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(formId).success) return <AccessState />;
  const db = getDb();
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  if (!can(workspace.role, "crm:forms_manage")) return <Alert><AlertDescription>{t("viewOnly")}</AlertDescription></Alert>;
  const form = await getCrmForm(db, session.user.id, tenantId, formId).catch((error: unknown) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
  if (!form) notFound();
  // A newsletter sign-up form is edited on its own screen, with the same builder.
  if (form.definition.newsletter) redirect(`/workspaces/${tenantId}/newsletter/forms/${formId}`);
  // Only forms this screen edits are recorded (a sign-up form has its own screen and permission).
  noteRecentOpen(session.user.id, tenantId, "form", formId);
  const [destinations, members] = await Promise.all([destinationOptions(db, session.user.id, tenantId), assignableMembers(db, session.user.id, tenantId)]);
  const pinned = await isHomePinned(db, session.user.id, tenantId, "form", formId);
  return <FormEditor pinned={pinned} canAddTask={can(workspace.role, "tasks:write")} origin={appOrigin()} ministryName={workspace.name} tenantId={tenantId} formId={formId} initial={form.definition} revision={form.definition.revision} destinations={destinations.options} members={members}
    invite={can(workspace.role, "members:write") ? { tenantId, owner: workspace.role === "owner" } : null}
    responseCount={form.responseCount} publication={form.publication} unpublishedChanges={form.unpublishedChanges} hostedAvailable={syntheticCrmFormsKey() !== null} />;
}
