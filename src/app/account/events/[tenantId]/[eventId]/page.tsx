import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { MyRegistrationScreen } from "@/components/events/my-registration";
import { serverNow } from "@/server/event-page";
import { eventsEnabled } from "@/server/events-mode";
import { myRegistration } from "@/server/my-events";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("PersonalHome.events"))("title"), robots: { index: false, follow: false } }; }

/** One of the person's own registrations: their check-in code, when and where, the calendar file and the way to change the answer. Theirs only. */
export default async function MyRegistrationPage({ params }: { params: Promise<{ tenantId: string; eventId: string }> }) {
  if (!eventsEnabled()) notFound();
  const session = await pageSession("personal"), { tenantId, eventId } = await params;
  const event = await myRegistration(getDb(), session.user.id, tenantId, eventId, serverNow());
  if (!event) notFound();
  const change = event.status !== "published" ? null : event.communitySlug ? `/communities/${encodeURIComponent(event.communitySlug)}/events/${event.eventId}` : event.publicPath;
  return <MyRegistrationScreen event={event} person={session.user.name} changeHref={change} />;
}
