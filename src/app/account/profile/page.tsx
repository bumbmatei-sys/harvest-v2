import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { SavedIcon, SettingsIcon } from "@/lib/phone-icons";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { pageSession } from "@/server/page-session";
import { getDb } from "@/db/client";
import { getAccountProfile } from "@/server/account-profile";
import { AccountProfileForm } from "@/components/account-profile-form";
import { AccountPhoneHeader } from "@/components/account/account-phone-header";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { YourData } from "@/components/your-data";
import { ShownAsAuthor } from "@/components/account/shown-as-author";
import { listMyAuthorChoices } from "@/server/authors";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { memberInitials } from "@/lib/community-members";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { listWorkspaces } from "@/server/workspaces";
import { ministryLogo } from "@/server/ministry-profile";
import { ministryHref } from "@/lib/ministry-switcher";
import { MinistryMark } from "@/components/phone-nav/phone-header";
import { pageTitle } from "@/lib/page-title";
export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, referrer: "no-referrer", title: await pageTitle("profile") }; }

/**
 * The personal profile. Desktop keeps the page as it was (brand header, title, email, the form, Your data). Phones (FA-4; prototype personal-account.js
 * `profile`) get a native full screen: the back bar, the initials and name with the email and the compact form with a full-width Save pill at the bottom.
 * Settings, Saved items and Help open from the account menu (Download my data and Delete account live in Settings).
 */
export default async function PersonalProfile() {
  const session = await pageSession("personal"), profile = await getAccountProfile(getDb(), session.user.id), t = await getTranslations("Invitations");
  // One failing read must not take the profile page down: the list says so and offers another try.
  const authorChoices = await listMyAuthorChoices(getDb(), session.user.id).catch(() => null);
  const screens = await getTranslations("AccountScreens"), nav = await getTranslations("ComponentsAppShell");
  const ministries = await Promise.all((await listWorkspaces(getDb(), session.user.id)).map(async (ministry) =>
    ({ tenantId: ministry.tenantId, name: ministry.name, logoUrl: await ministryLogo(getDb(), session.user.id, ministry.tenantId).catch(() => null) })));
  return <DiscoverFrame signedIn tab="profile" titleAligned brand={t("personalBrand")} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:pb-16 lg:py-16">
    <div className="mx-auto max-w-xl space-y-6 max-lg:space-y-5 lg:max-w-2xl" data-account-screen="profile">
      <AccountPhoneHeader title={t("profileTitle")} backHref="/account/welcome" backLabel={screens("back")} />
      <h1 className="text-3xl font-semibold max-lg:sr-only">{t("profileTitle")}</h1>
      <div className="flex flex-col items-center gap-1 text-center lg:hidden" data-account-profile-card="">
        <Avatar aria-hidden="true" className="mb-2 size-20"><AvatarFallback className="bg-accent-sage-soft text-accent-sage text-2xl font-semibold">{memberInitials(profile.name || profile.email)}</AvatarFallback></Avatar>
        {profile.name && <p className="max-w-full truncate text-base font-semibold">{profile.name}</p>}
        <p className="max-w-full text-sm text-muted-foreground [overflow-wrap:anywhere]">{profile.email}</p>
      </div>
      <p className="max-lg:hidden">{profile.email}</p>
      {/* Desktop: what left the rail (founder, 22 Dec 2026). The phone has these in its account menu. */}
      <nav aria-label={screens("profileShortcuts")} className="flex max-w-xl flex-col gap-2 max-lg:hidden" data-profile-shortcuts="">
        {[...(personalAppGates().saved ? [{ href: "/account/saved", label: nav("phoneApps.saved"), icon: SavedIcon }] : []), { href: "/account/preferences", label: nav("phoneApps.settings"), icon: SettingsIcon }].map(({ href, label, icon: Icon }) =>
          <Button key={href} asChild variant="outline" className="min-h-11 justify-between"><Link href={href}><span className="flex items-center gap-3"><Icon aria-hidden="true" />{label}</span><ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Link></Button>)}
      </nav>
      {/* The way into a ministry from the personal app, on a phone and on a wide screen. */}
      {ministries.length > 0 && <section aria-labelledby="your-ministries" className="max-w-xl space-y-2" data-profile-ministries="">
        <h2 id="your-ministries" className="text-sm font-medium text-muted-foreground">{screens("yourMinistries")}</h2>
        {ministries.map((ministry) => <Button key={ministry.tenantId} asChild variant="outline" className="h-auto min-h-12 w-full justify-between py-1.5"><Link href={ministryHref(ministry.tenantId)}>
          <span className="flex min-w-0 items-center gap-3"><MinistryMark logoUrl={ministry.logoUrl} /><span className="truncate">{ministry.name}</span></span><ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Link></Button>)}
      </section>}
      <div className="max-w-xl"><AccountProfileForm mode="profile" initial={{ name: profile.name, locale: profile.locale, cityRegion: profile.cityRegion }} /></div>
      <ShownAsAuthor initial={authorChoices} />
      {ministerDirectoryEnabled() && <Button asChild variant="outline" className="min-h-11 w-full max-w-xl justify-between">
        <Link href="/account/minister">{(await getTranslations("MinisterProfile"))("title")}<ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Link></Button>}
      <div className="max-w-xl max-lg:hidden"><YourData /></div>
      <Button asChild variant="outline" className="min-h-11 max-lg:hidden"><Link href="/account/welcome">{t("accountHome")}</Link></Button>
    </div>
  </DiscoverFrame>;
}
