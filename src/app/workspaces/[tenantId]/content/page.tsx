import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { ContentList } from "@/components/content/content-list";
import { uuidInput } from "@/lib/contact-input";
import { getWorkspace } from "@/server/workspaces";
import { AccessError } from "@/server/permissions";
import { timeZoneOrDefault } from "@/lib/time-zone";
import { listContent } from "@/server/content-list";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("ContentList"))("title") }; }

// Publish's one list of social posts, newsletters and articles. Each source keeps its own permission; a person who may read none of them sees nothing.
export default async function ContentPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const first = await listContent(getDb(), session.user.id, tenantId, {});
  if (!first.readable.length && !first.failed.length) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  return <ContentList tenantId={tenantId} timeZone={timeZoneOrDefault(workspace.timeZone)} initial={first} />;
}
