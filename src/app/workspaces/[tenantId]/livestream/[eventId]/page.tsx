import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { LivestreamSetup, type SetupEvent } from "@/components/livestream/livestream-setup";
import { uuidInput } from "@/lib/contact-input";
import { communityLiveEnabled, listLiveEvents, liveCommunityIsPublic, readLiveNotes } from "@/server/community-live";
import { liveDonationLink } from "@/server/community-live-donation";
import { listMinistryLive } from "@/server/community-live-ministry";
import { livePrayerCollectionEnabled } from "@/server/community-live-prayer";
import { docsEnabled } from "@/server/docs-access";
import { getDoc } from "@/server/docs";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";

type Props = { params: Promise<{ tenantId: string; eventId: string }>; searchParams: Promise<{ community?: string }> };

// Set up one livestream (`new` or an existing one) in a community this person manages.
export default async function LivestreamSetupPage({ params, searchParams }: Props) {
  if (!communityLiveEnabled()) notFound();
  const session = await pageSession(), { tenantId, eventId } = await params, { community: slug } = await searchParams, db = getDb(), me = session.user.id;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const data = await listMinistryLive(db, me, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!data) return <AccessState />;
  const community = data.communities.find((item) => item.slug === slug);
  if (!community || (eventId !== "new" && !z.uuid().safeParse(eventId).success)) notFound();
  let event: SetupEvent | null = null, giveUrl = "", notes: { id: string; title: string } | null = null;
  if (eventId !== "new") {
    const found = data.events.find((item) => item.id === eventId && item.communitySlug === community.slug) ?? (await listLiveEvents(db, me, community.slug, eventId))[0];
    if (!found) notFound();
    event = found;
    giveUrl = (await liveDonationLink(db, me, community.slug, eventId)).url ?? "";
    if (docsEnabled()) {
      const { docId } = await readLiveNotes(db, me, community.slug, eventId, true) as { docId: string | null };
      // A chosen document the person can no longer open keeps its place without a name.
      if (docId) notes = { id: docId, title: await getDoc(db, me, tenantId, docId).then((value) => value.doc.title, (error: unknown) => { if (error instanceof AccessError) return ""; throw error; }) };
    }
  }
  return <LivestreamSetup key={event?.id ?? "new"} tenantId={tenantId} community={community} event={event} giveUrl={giveUrl} notes={notes}
    notesOn={docsEnabled()} prayerOn={livePrayerCollectionEnabled()} controlRoom={community.controlRoom} publicCommunity={await liveCommunityIsPublic(db, community.slug)} />;
}
