import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { requireOfficeScreens } from "@/server/office-gate";
import { browserState } from "@/server/office-browser";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { appOrigin } from "@/lib/site-address";
import { AccessState } from "@/components/access-state";
import { OfficeBrowser } from "@/components/office/browser/browser";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("OfficeBrowser");
  return { title: t("pageTitle") };
}

// Office Browser screen. 404 before any session work while the non-production Office gate is closed; owners and admins (a collaborator with Office
// access) only, the neutral answer for everyone else. The page reads the person's own bookmarks and notice state; open tabs are never stored.
export default async function BrowserPage({ params }: { params: Promise<{ tenantId: string }> }) {
  requireOfficeScreens();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "office:browser")) return <AccessState />;
  const state = await browserState(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!state) return <AccessState />;
  return <OfficeBrowser tenantId={tenantId} appOrigin={appOrigin()} initialBookmarks={state.bookmarks} noticeDismissed={state.noticeDismissed} />;
}
