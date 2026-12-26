import { getTranslations } from "next-intl/server";
import { LegalLinks } from "@/components/legal/legal-links";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Illustration } from "@/components/illustration/illustration";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { FollowSystemTheme } from "@/components/theme-controls";

export async function PublicFrame({ children,personal=false,externalOffers=false,notice=true,header,footer,footerClassName,mainClassName,headerClassName,after,wide=false,surfaceClassName }: {
  /** Replaces the page's background and text colour (the Bible reader's reading themes). */ surfaceClassName?:string;
  /** Fills the width (inside the member shell) instead of the centred 6xl column. */ wide?:boolean; children: React.ReactNode;personal?:boolean;externalOffers?:boolean;notice?:boolean;
  /** Extra classes for the header row (the free app's phone top bar has no rule under it). */ headerClassName?:string;
  /** Rendered after the page, outside main (the free app's fixed phone dock). */ after?:React.ReactNode;
  /** Replaces the main area's vertical padding (a phone-first page such as Discover starts closer to its top bar). */ mainClassName?:string;
  /** Replaces the brand row (a public page with its own top bar, such as a course or product landing page). */ header?:React.ReactNode;
  /** Content of the shared footer row, shown in place of the notice (the landing page's creator and seller line). */ footer?:React.ReactNode;
  /** Extra classes for the footer row (a phone detail view hides it). */ footerClassName?:string }) {
  const t = await getTranslations("Connect");
  const landing=await getTranslations("LandingEditor");
  const brand=personal?(await getTranslations("Invitations"))("personalBrand"):t("brand");
  return <div className={`min-h-dvh ${surfaceClassName??"bg-background"} pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]`}>
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{t("skipToContent")}</a>
    <header className={`border-b ${headerClassName??""}`}>
      <div className={`mx-auto flex ${wide?"":"max-w-6xl"} flex-wrap items-center justify-between gap-3 px-4 py-5 lg:px-6`}>
        {header ?? <><p className="flex items-center gap-2 text-base font-semibold"><HarvestLogo className="size-6 text-foreground" />{brand}</p>
        <Badge variant="outline" lang="en">{t("language")}</Badge></>}
      </div>
    </header>
    <main id="main-content" tabIndex={-1} className={`mx-auto ${wide?"":"max-w-6xl"} px-4 outline-none lg:px-6 ${mainClassName??"py-10 sm:py-16"}`}>{children}</main>
    {(notice||footer)&&<footer className={`mx-auto max-w-6xl border-t px-4 py-6 text-sm text-muted-foreground lg:px-6 ${footerClassName??""}`}>{footer??<p>{externalOffers?landing("offersNotice"):t("freeNotice")}</p>}<LegalLinks /></footer>}
    {after}
    {personal&&<FollowSystemTheme />}
  </div>;
}

export async function PublicUnavailable() {
  const t = await getTranslations("Connect");
  return <PublicFrame><div className="space-y-5">
    <Illustration name="notFound" />
    <h1 className="text-3xl font-semibold tracking-tight">{t("unavailableTitle")}</h1>
    <p className="max-w-prose text-base text-muted-foreground">{t("unavailableBody")}</p>
    <Button asChild className="min-h-11"><Link prefetch={false} href="/resources/start">{t("browseResources")}</Link></Button>
  </div></PublicFrame>;
}
