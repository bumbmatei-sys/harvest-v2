import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { LivestreamHome } from "@/components/livestream/livestream-home";
import { uuidInput } from "@/lib/contact-input";
import { communityLiveEnabled } from "@/server/community-live";
import { listMinistryLive } from "@/server/community-live-ministry";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { pageTitle } from "@/lib/page-title";

export async function generateMetadata() { return { title: await pageTitle("livestream") }; }

// The ministry's livestreams across the communities this person manages; behind the Live gates.
export default async function LivestreamPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!communityLiveEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const data = await listMinistryLive(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!data) return <AccessState />;
  return <LivestreamHome tenantId={tenantId} communities={data.communities} events={data.events} />;
}
