import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { BibleClientProvider } from "@/lib/bible/client";

/**
 * A full-screen Bible view (books, versions, languages, search): native on phones (no top pill and no dock; the view draws its own back bar), the
 * free app's frame with the rail on desktop.
 */
export async function BibleScreen({ owner, children }: { /** The signed-in person's id, null for a visitor. */ owner: string | null; children: React.ReactNode }) {
  const signedIn = owner !== null;
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn={signedIn} tab="bible" titleAligned brand={brand} headerClassName="max-lg:hidden"
    mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] lg:py-16">
    <BibleClientProvider owner={owner}><Suspense>{children}</Suspense></BibleClientProvider>
  </DiscoverFrame>;
}
