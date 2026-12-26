import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { StartCampaign } from "@/components/campaigns/start-campaign";
import { campaignTypes } from "@/lib/campaigns";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("CampaignWizard"))("newPageTitle") };
}

export default async function NewCampaignPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; /** `person`: who to add to the project once it exists. */ searchParams: Promise<{ person?: string; type?: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) notFound();
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) notFound();
  if (!can(workspace.role, "campaigns:write")) return <AccessState href={`/workspaces/${tenantId}/campaigns`} />;
  const person = uuidInput.safeParse((await searchParams).person);
  // A link may arrive with a type chosen (the First steps card): shown as chosen, and nothing is made until it is pressed.
  const asked = (await searchParams).type, chosen = campaignTypes.find((type) => type === asked) ?? null;
  return <StartCampaign tenantId={tenantId} personId={person.success ? person.data : undefined} chosen={chosen} />;
}
