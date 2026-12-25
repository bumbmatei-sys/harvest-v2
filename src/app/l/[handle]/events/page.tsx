import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { isBrandTheme } from "@/lib/theme-registry";
import { bioLink } from "@/lib/site-address";
import { getPublicBio } from "@/server/link-in-bio";
import { publicEventArt } from "@/server/public-event-cover";
import { publicMinistryEvents } from "@/server/public-events";
import { EventList } from "@/components/public-ministry/event-list";

// The listed events that are not over ("See all" on the page). An unpublished page answers the same 404 as an unknown one.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  return { alternates: { canonical: `${bioLink(handle)}/events` }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function EventListPage({ params }: Props) {
  const { handle } = await params, db = getDb();
  const view = await getPublicBio(db, handle);
  if (!view) notFound();
  const events = (await publicMinistryEvents(db, handle)).map(({ slug, title, startsAt, timeZone, online, location, repeats }) => ({ slug, title, startsAt, timeZone, online, location, repeats, cover: false }));
  if (events[0]) events[0].cover = (await publicEventArt(db, handle, events[0].slug).catch(() => null))?.hasCover ?? false;
  const brand = view.brandTheme && isBrandTheme(view.brandTheme) ? view.brandTheme : "original";
  const script = `(function(){var d=document.documentElement,s=${JSON.stringify(view.scheme)},m=s==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):s;d.dataset.brandTheme=${JSON.stringify(brand)};d.dataset.theme=m;d.classList.toggle('dark',m==='dark')})()`;
  return <><script dangerouslySetInnerHTML={{ __html: script }} /><EventList handle={handle} name={view.name} link={`${bioLink(handle)}/events`} events={events} /></>;
}
