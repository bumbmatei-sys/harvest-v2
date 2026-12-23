import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { listBibleSaved } from "@/server/personal-bible";
import { savedVerses } from "@/lib/saved-verses";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { searchDiscover } from "@/server/discover/public";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning } from "@/server/free-catalog";
import { freeCreateOptions } from "@/server/free-create";
import { pageSession } from "@/server/page-session";
import { listPersonalPins } from "@/server/personal-pins";
import { communitiesEnabled } from "@/server/communities-mode";
import { listSavedPosts } from "@/server/saved-posts";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { SavedItems } from "@/components/account/saved-items";
import { courseState } from "@/components/catalog/learning/my-course";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Saved (FA-4 + personal pins): the person's private pins (`note`, `prayer`, `reminder`) and, when Discover is open, their Discover saves
 * read through Discover's own search with "saved only" (the database function shows a save only while its listing is public). Phones also offer the
 * course the person is part way through.
 */
export default async function Saved() {
  const session = await pageSession("personal"), t = await getTranslations("AccountScreens");
  const discoverOpen = discoverGateOpen();
  const db = getDb();
  const [verses, pins, page, courses, create, posts] = await Promise.all([
    // The Bible's bookmarks, highlights and reflections: the same records its own Saved tab reads.
    bibleScreensEnabled() ? listBibleSaved(db, session.user.id) : Promise.resolve([]),
    // Pins point at notes, prayers and reminders: none are shown where those screens are closed.
    freeCatalogEnabled() ? listPersonalPins(db, session.user.id) : Promise.resolve([]),
    discoverOpen
      ? searchDiscover(db, new URLSearchParams({ saved: "1" }), discoverRouteDeps(), session.user.id)
      : Promise.resolve({ items: [], next: null }),
    freeCatalogEnabled() ? listMyLearning(db, session.user.id).catch(() => []) : Promise.resolve([]),
    freeCreateOptions(db, session.user.id),
    communitiesEnabled() ? listSavedPosts(db, session.user.id) : Promise.resolve({ items: [], next: null }),
  ]);
  const serializedPins = pins.map((pin) => ({
    id: pin.id,
    itemType: pin.itemType,
    dueOn: pin.dueOn,
    itemId: pin.itemId,
    title: pin.title,
    text: pin.text,
    createdAt: new Date(pin.createdAt).toISOString(),
  }));
  const next = courses.find((course) => courseState(course) === "inProgress");
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "saved", title: t("saved.heading"), signedIn: true, name: session.user.name, returnTo: "/account/saved", create };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="profile" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="mx-auto w-full max-w-2xl lg:max-w-none lg:space-y-6" data-account-screen="saved">
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("saved.title")}</h1>
      <SavedItems verses={savedVerses(verses)} items={page.items} more={page.next !== null} pins={serializedPins} discoverOpen={discoverOpen} notes={freeCatalogEnabled()} posts={posts}
        resume={next ? { slug: next.slug, title: next.title, completed: next.completed, lessons: next.lessons } : null} />
    </div>
  </DiscoverFrame>;
}
