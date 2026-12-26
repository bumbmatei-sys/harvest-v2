import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { pageSession } from "@/server/page-session";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { SavedVerses } from "@/components/bible/saved-verses";
import { BibleClientProvider } from "@/lib/bible/client";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("saved") }; }

/** Bible > Bookmarks: the signed-in person's saved verses (bookmarks, highlights and reflections). Private to them. */
export default async function SavedVersesPage() {
  if (!bibleScreensEnabled()) notFound();
  const session = await pageSession("personal");
  const create = await freeCreateOptions(getDb(), session.user.id);
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "bible", page: "bookmarks", signedIn: true, name: session.user.name, returnTo: "/account/bible/saved", create };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="bible" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={`${freePhoneHeaderClass(phone.unified)} ${toolHeaderClass}`}
    mainClassName={`${toolMainClass} pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <BibleClientProvider owner={session.user.id}><SavedVerses /></BibleClientProvider>
  </DiscoverFrame>;
}
