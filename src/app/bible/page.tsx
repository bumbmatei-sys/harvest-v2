import { getDb } from "@/db/client";
import { freeCreateOptions } from "@/server/free-create";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { optionalSession } from "@/server/page-session";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { BibleReader } from "@/components/bible/bible-reader";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { BibleClientProvider } from "@/lib/bible/client";
import { appOriginIfConfigured } from "@/lib/site-address";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("bible") }; }

/**
 * The free app's Bible reader (Bible > Read; founder, 12 Dec 2026). Reading is open to everyone; saving verses needs a signed-in person. The page's
 * colours follow the chosen reading theme (`--reading-*`, set by the reader).
 */
export default async function BiblePage() {
  if (!bibleScreensEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const create = session && unifiedNavEnabled() ? await freeCreateOptions(getDb(), session.user.id) : undefined;
  return <DiscoverFrame signedIn={session !== null} tab="bible" titleAligned brand={brand} headerClassName="max-lg:hidden"
    surfaceClassName="bg-[var(--reading-bg,var(--background))] transition-colors" mainClassName={`pt-0 pb-10 lg:py-10 ${phoneDockPadding}`}>
    <BibleClientProvider owner={session?.user.id ?? null}><Suspense>
      <BibleReader phone={{ unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "bible", page: "read", signedIn: session !== null, name: session?.user.name, returnTo: "/bible", create }} shareBase={appOriginIfConfigured() ?? ""} />
    </Suspense></BibleClientProvider>
  </DiscoverFrame>;
}
