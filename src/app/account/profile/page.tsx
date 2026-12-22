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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { memberInitials } from "@/lib/community-members";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * The personal profile. Desktop keeps the page as it was (brand header, title, email, the form, Your data). Phones (FA-4; prototype personal-account.js
 * `profile`) get a native full screen: the back bar, the initials and name with the email and the compact form with a full-width Save pill at the bottom.
 * Preferences, Saved items and Help open from the account menu (Download my data and Delete account live in Preferences).
 */
export default async function PersonalProfile() {
  const session = await pageSession("personal"), profile = await getAccountProfile(getDb(), session.user.id), t = await getTranslations("Invitations");
  const screens = await getTranslations("AccountScreens");
  return <DiscoverFrame signedIn tab="profile" titleAligned brand={t("personalBrand")} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:pb-16 lg:py-16">
    <div className="mx-auto max-w-xl space-y-6 max-lg:space-y-5 lg:max-w-2xl" data-account-screen="profile">
      <AccountPhoneHeader title={t("profileTitle")} backHref="/account/welcome" backLabel={screens("back")} />
      <h1 className="text-3xl font-semibold max-lg:sr-only">{t("profileTitle")}</h1>
      <div className="flex flex-col items-center gap-1 text-center lg:hidden" data-account-profile-card="">
        <Avatar aria-hidden="true" className="mb-2 size-20"><AvatarFallback className="bg-accent-sage-soft text-accent-sage text-2xl font-semibold">{memberInitials(profile.name || profile.email)}</AvatarFallback></Avatar>
        {profile.name && <p className="max-w-full truncate text-base font-semibold">{profile.name}</p>}
        <p className="max-w-full truncate text-sm text-muted-foreground">{profile.email}</p>
      </div>
      <p className="max-lg:hidden">{profile.email}</p>
      <div className="max-w-xl"><AccountProfileForm mode="profile" initial={{ name: profile.name, locale: profile.locale, cityRegion: profile.cityRegion }} /></div>
      {ministerDirectoryEnabled() && <Button asChild variant="outline" className="min-h-11 w-full max-w-xl justify-between">
        <Link href="/account/minister">{(await getTranslations("MinisterProfile"))("title")}<ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Link></Button>}
      <div className="max-w-xl max-lg:hidden"><YourData /></div>
      <Button asChild variant="outline" className="min-h-11 max-lg:hidden"><Link href="/account/welcome">{t("accountHome")}</Link></Button>
    </div>
  </DiscoverFrame>;
}
