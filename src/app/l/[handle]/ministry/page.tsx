import { bioIsUnlisted } from "@/server/public-address";
import { bioLink } from "@/lib/site-address";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { isBrandTheme } from "@/lib/theme-registry";
import { getPublicBio } from "@/server/link-in-bio";
import { ministryGivingMethods } from "@/server/ways-to-give";
import { ministryModel } from "@/server/public-ministry";
import { publicMinistryEvents } from "@/server/public-events";
import { optionalSession } from "@/server/page-session";
import { MinistryPage } from "@/components/public-ministry/ministry-page";

// The public ministry page (founder mockup, docs/design/public-page). A handle that is missing or unpublished answers the same 404.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const view = await getPublicBio(getDb(), handle);
  if (!view) return { title: "Not found", robots: { index: false, follow: false } };
  const unlisted = await bioIsUnlisted(getDb(), handle);
  return { robots: unlisted ? { index: false, follow: false } : undefined, alternates: { canonical: `${bioLink(handle)}/ministry` }, title: view.name, description: view.bio.slice(0, 160) || undefined, referrer: "no-referrer" };
}

export default async function MinistryPublicPage({ params }: Props) {
  const { handle } = await params, db = getDb();
  const view = await getPublicBio(db, handle);
  if (!view) notFound();
  const hasWays = (await ministryGivingMethods(db, handle)).length > 0;
  const session = await optionalSession().catch(() => null);
  const model = ministryModel(view, handle, { giveHref: hasWays ? `/@${encodeURIComponent(handle)}/give` : null, events: await publicMinistryEvents(db, handle), signedIn: session !== null });
  // Light or dark follows the visitor's device unless the owner fixed it, as on the link in bio page. Only validated values are written.
  const brand = view.brandTheme && isBrandTheme(view.brandTheme) ? view.brandTheme : "original";
  const script = `(function(){var d=document.documentElement,s=${JSON.stringify(view.scheme)},m=s==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):s;d.dataset.brandTheme=${JSON.stringify(brand)};d.dataset.theme=m;d.classList.toggle('dark',m==='dark')})()`;
  return <><script dangerouslySetInnerHTML={{ __html: script }} /><MinistryPage model={model} followOpen={churchDirectoryListingEnabled()} /></>;
}
