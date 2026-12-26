import { getTranslations } from "next-intl/server";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { BibleClientProvider } from "@/lib/bible/client";
import { appOriginIfConfigured } from "@/lib/site-address";
import { ShareBaseProvider } from "./share-plan";

/** A full-screen plan view on phones (no top pill, no dock), the free app's frame on desktop, with the Bible client for the text and settings. */
export async function PlanFrame({ owner, children }: { owner: string | null; children: React.ReactNode }) {
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn={owner !== null} tab="bible" titleAligned brand={brand} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-2 lg:py-16">
    <BibleClientProvider owner={owner}><ShareBaseProvider value={appOriginIfConfigured() ?? ""}>{children}</ShareBaseProvider></BibleClientProvider>
  </DiscoverFrame>;
}
