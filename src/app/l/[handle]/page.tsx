import { waysToGiveEnabled } from "@/server/ways-to-give-mode";
import { bioIsUnlisted, publicPerson } from "@/server/public-address";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { isBrandTheme } from "@/lib/theme-registry";
import { BioPageView } from "@/components/link-in-bio/bio-view";
import { FollowButton } from "@/components/public-ministry/follow-button";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { optionalSession } from "@/server/page-session";
import { getPublicBio } from "@/server/link-in-bio";
import { publicGiveData } from "@/server/public-give";
import { PersonPage } from "@/components/ministers/person-page";
import { bioLink } from "@/lib/site-address";

// The public link-in-bio page. A handle that is missing, unpublished or not served here answers the same 404; no draft text ever reaches the metadata.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const view = await getPublicBio(getDb(), handle);
  if (!view) {
    // A person's page is for whoever has the link: never indexed.
    const person = await publicPerson(getDb(), handle);
    return { title: person?.displayName ?? "Not found", robots: { index: false, follow: false }, referrer: "no-referrer" };
  }
  const unlisted = await bioIsUnlisted(getDb(), handle);
  return { robots: unlisted ? { index: false, follow: false } : undefined, alternates: { canonical: `${bioLink(handle)}` }, title: view.name, description: view.bio.slice(0, 160) || undefined, referrer: "no-referrer" };
}

export default async function BioPage({ params }: Props) {
  const { handle } = await params;
  const view = await getPublicBio(getDb(), handle);
  if (!view) {
    const person = await publicPerson(getDb(), handle);
    if (!person) notFound();
    return <PersonPage person={person} />;
  }
  // Colours come from the ministry's brand; light or dark follows the visitor's device unless the owner fixed it. Only validated values are written.
  const brand = view.brandTheme && isBrandTheme(view.brandTheme) ? view.brandTheme : "original";
  const signedIn = churchDirectoryListingEnabled() && (await optionalSession().catch(() => null)) !== null;
  const follow = churchDirectoryListingEnabled() ? <div className="[&_a]:h-12 [&_a]:w-full [&_a]:rounded-full [&_button]:h-12 [&_button]:w-full [&_button]:rounded-full [&_a]:border-0 [&_a]:bg-card [&_a]:shadow-soft [&_button]:border-0 [&_button]:bg-card [&_button]:shadow-soft [&>div]:mt-0 [&>div]:justify-items-stretch">
    <FollowButton plain handle={handle} signInHref={signedIn ? undefined : `/sign-in?next=${encodeURIComponent(`/@${encodeURIComponent(handle)}`)}`} /></div> : undefined;
  const script = `(function(){var d=document.documentElement,s=${JSON.stringify(view.scheme)},m=s==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):s;d.dataset.brandTheme=${JSON.stringify(brand)};d.dataset.theme=m;d.classList.toggle('dark',m==='dark')})()`;
  return <div className="min-h-dvh bg-background text-foreground pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"><script dangerouslySetInnerHTML={{ __html: script }} /><BioPageView view={view} handle={handle} shareUrl={bioLink(handle)} follow={follow} reports={waysToGiveEnabled()} givePage={(await publicGiveData(getDb(), handle)).funds.length > 0} /></div>;
}
