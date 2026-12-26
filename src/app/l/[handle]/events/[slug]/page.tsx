import { bioIsUnlisted } from "@/server/public-address";
import { bioLink } from "@/lib/site-address";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { isBrandTheme } from "@/lib/theme-registry";
import { getPublicBio } from "@/server/link-in-bio";
import { ministryModel } from "@/server/public-ministry";
import { publicEventArt } from "@/server/public-event-cover";
import { cancelledPublicEvent, publicMinistryEvent, publishedEventLink } from "@/server/public-events";
import { CancelledEventPage } from "@/components/public-ministry/cancelled-event";
import { optionalSession } from "@/server/page-session";
import { serverNow } from "@/server/event-page";
import { EventPage } from "@/components/public-ministry/event-page";

// One listed public event. Missing, unlisted and draft events and unpublished pages answer the same 404.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string; slug: string }>; /** An email's answer button: the answer is made ready, never given by opening the link. */ searchParams?: Promise<{ answer?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, slug } = await params;
  const event = await publicMinistryEvent(getDb(), handle, slug);
  if (!event) return { title: "Not found", robots: { index: false, follow: false } };
  const unlisted = await bioIsUnlisted(getDb(), handle);
  return { robots: unlisted ? { index: false, follow: false } : undefined, alternates: { canonical: `${bioLink(handle)}/events/${encodeURIComponent(slug)}` }, title: event.title, description: event.description.slice(0, 160) || undefined, referrer: "no-referrer" };
}

// The page follows the ministry's own theme, applied before it is painted.
const themeScript = (brand: string, scheme: string) => {
  return `(function(){var d=document.documentElement,s=${JSON.stringify(scheme)},m=s==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):s;d.dataset.brandTheme=${JSON.stringify(brand)};d.dataset.theme=m;d.classList.toggle('dark',m==='dark')})()`;
};

export default async function PublicEventPage({ params, searchParams }: Props) {
  const { handle, slug } = await params, db = getDb();
  const { answer } = (await searchParams) ?? {}, suggested = answer === "going" ? "going" as const : answer === "not-going" ? "not_going" as const : undefined;
  const [view, event] = await Promise.all([getPublicBio(db, handle), publicMinistryEvent(db, handle, slug)]);
  if (!view) notFound();
  if (!event) {
    // A listed event that was cancelled keeps its page, with the ministry's words.
    const cancelled = await cancelledPublicEvent(db, handle, slug);
    if (cancelled) {
      const model = ministryModel(view, handle, { giveHref: null, signedIn: false });
      const brand = view.brandTheme && isBrandTheme(view.brandTheme) ? view.brandTheme : "original";
      return <><script dangerouslySetInnerHTML={{ __html: themeScript(brand, view.scheme) }} /><CancelledEventPage model={model} event={cancelled} /></>;
    }
    const link = publishedEventLink(view, slug);
    if (link) redirect(link);
    notFound();
  }
  const session = await optionalSession().catch(() => null);
  const art = await publicEventArt(db, handle, slug).catch(() => ({ hasCover: false, variant: undefined }));
  const coverUrl = art.hasCover ? `/@${encodeURIComponent(handle)}/events/${encodeURIComponent(slug)}/cover` : null;
  const model = ministryModel(view, handle, { giveHref: null, signedIn: session !== null });
  const brand = view.brandTheme && isBrandTheme(view.brandTheme) ? view.brandTheme : "original";
  return <><script dangerouslySetInnerHTML={{ __html: themeScript(brand, view.scheme) }} /><EventPage suggested={suggested} model={model} event={event} coverUrl={coverUrl} landscape={art.variant} ended={new Date(event.endsAt).getTime() <= serverNow()} /></>;
}
