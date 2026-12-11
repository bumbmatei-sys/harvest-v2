"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, BookOpen, Ellipsis, ExternalLink, Info, LayoutGrid, Mail, MessagesSquare, Package, Share2 } from "lucide-react";
import type { DiscoverCard } from "@/server/discover/public";
import { BioCover, BioHeader } from "@/components/link-in-bio/bio-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PillRow } from "@/components/phone-nav/page-pills";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { creatorBioView, type CreatorProfileView, type CreatorTab } from "@/lib/creator-page";
import { CreatorAbout } from "./creator-about";
import { CreatorListings } from "./creator-listings";

const tabIcons = { all: LayoutGrid, community: MessagesSquare, course: BookOpen, product: Package } as const;

/**
 * A ministry's or creator's public page, laid out as the storefront (Eden bio-019 and bio-003): a cover, the centred photo, name, line and one row of link icons
 * (the link in bio header), About and Share, the type pills (the shared PillRow) and a compact grid of the Discover cards (rows on a phone). On a phone the cover reaches
 * the top of the screen with the back and More buttons floating on it. About is a dialog; Share is a dialog.
 */
export function CreatorPage({ tenant, link, view, tabs, active, items, next, author, saves }: { tenant: string; /** The page's shareable address, built on the server. */ link: string; view: CreatorProfileView; tabs: CreatorTab[]; active: CreatorTab["id"]; items: DiscoverCard[]; next: string | null;
  /** An author page (/creators/{tenantId}/authors/{authorId}): the same page for one author's courses and products in the ministry. */
  author?: { id: string; name: string };
  /** The viewer's Discover saves for the phone rows' bookmarks (see CreatorListings). */ saves?: { keys: readonly string[]; signedIn: boolean; signInHref: string } }) {
  const t = useTranslations("Creator"), router = useRouter(), [sharing, setSharing] = useState(false), [about, setAbout] = useState(false);
  const menu = <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <PhoneRoundButton label={t("more")} data-creator-more=""><Ellipsis aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem className="min-h-11" onSelect={() => setSharing(true)}><Share2 aria-hidden="true" />{t("share")}</DropdownMenuItem>
      {view.website && <DropdownMenuItem asChild className="min-h-11"><a href={view.website} target="_blank" rel="nofollow noopener noreferrer ugc"><ExternalLink aria-hidden="true" />{t("website")}</a></DropdownMenuItem>}
      {view.email && <DropdownMenuItem asChild className="min-h-11"><a href={`mailto:${view.email}`}><Mail aria-hidden="true" />{t("email")}</a></DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;
  const bio = creatorBioView(view);
  return <div className="space-y-5 lg:space-y-8">
    <div className="space-y-4" data-creator-header="">
      {/* The cover reaches the top of the screen on a phone, with the back and More buttons floating on it (round 44px, a soft backdrop). */}
      <div className="relative -mx-4 -mt-[calc(0.25rem+env(safe-area-inset-top))] [&_[data-bio-cover]]:h-44 lg:mx-0 lg:mt-0 lg:overflow-hidden lg:rounded-2xl">
        <BioCover cover={view.cover} />
        <div className="absolute inset-x-4 top-[calc(0.5rem+env(safe-area-inset-top))] flex items-center justify-between lg:hidden" data-testid="phone-detail-header">
          <span className="rounded-full bg-background/50 backdrop-blur-md">
            <PhoneRoundButton label={t("back")} onClick={() => (window.history.length > 1 ? router.back() : router.push("/discover"))} data-testid="phone-detail-back"><ArrowLeft aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
          </span>
          <span className="rounded-full bg-background/50 backdrop-blur-md">{menu}</span>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 @container">
        <BioHeader view={bio} photo={view.logo} preview={false} Title="h1" />
        {/* Phone (prototype creator page): the description reads on the page; About keeps the times, places and links. */}
        {view.description && <p className="w-full text-[15px] leading-relaxed break-words lg:hidden" data-creator-description="">{view.description}</p>}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {view.hasAbout && <Button type="button" variant="outline" className="min-h-11 rounded-full shadow-soft! lg:min-h-9" onClick={() => setAbout(true)}><Info aria-hidden="true" />{t("about.title")}</Button>}
          <Button type="button" variant="outline" className="min-h-11 rounded-full shadow-soft! max-lg:hidden lg:min-h-9" onClick={() => setSharing(true)}><Share2 aria-hidden="true" />{t("share")}</Button>
        </div>
      </div>
    </div>
    <section className="mx-auto w-full max-w-md min-w-0 space-y-4 lg:max-w-[60rem]" aria-label={t("listingsLabel")}>
      {tabs.length > 2 && <div className="flex justify-center"><PillRow id={`creator-${tenant}`} label={t("tabsLabel")} className="w-fit max-w-full" items={tabs.map((tab) => ({ id: tab.id, href: tab.href, label: `${t(`tabs.${tab.id}`)} ${tab.count}`, icon: tabIcons[tab.id], active: tab.id === active }))} /></div>}
      <CreatorListings key={active} tenant={tenant} type={active === "all" ? null : active} initial={items} next={next} author={author} saves={saves} />
    </section>
    <CreatorAbout view={view} open={about} onOpenChange={setAbout} />
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={t("shareTitle")} />
  </div>;
}
