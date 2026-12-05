"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, BookOpen, Ellipsis, ExternalLink, LayoutGrid, Mail, MessagesSquare, Package, Share2 } from "lucide-react";
import type { DiscoverCard } from "@/server/discover/public";
import { BioCover } from "@/components/link-in-bio/bio-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PillRow } from "@/components/phone-nav/page-pills";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { creatorInitials, type CreatorProfileView, type CreatorTab } from "@/lib/creator-page";
import { CreatorAbout } from "./creator-about";
import { CreatorListings } from "./creator-listings";
import { CreatorSummary } from "./creator-summary";

const tabIcons = { all: LayoutGrid, community: MessagesSquare, course: BookOpen, product: Package } as const;

/**
 * A ministry's or creator's public page: a full-bleed cover with floating round back and More buttons (Share inside More) and a compact header
 * with the name as the page's h1, the figure strip, the type pills (the shared PillRow, counts as plain numbers), About and the listings. From 1024px the summary card and
 * About sit in a left column beside the tabs and listings. Shares the Discover cards and rows; nothing is rebuilt here.
 */
export function CreatorPage({ tenant, link, view, tabs, active, items, next }: { tenant: string; /** The page's shareable address, built on the server. */ link: string; view: CreatorProfileView; tabs: CreatorTab[]; active: CreatorTab["id"]; items: DiscoverCard[]; next: string | null }) {
  const t = useTranslations("Creator"), router = useRouter(), [sharing, setSharing] = useState(false);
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
  return <div className="space-y-5 lg:space-y-8">
    <div className="space-y-4 lg:hidden" data-creator-header="">
      {/* Full-bleed cover from the very top of the screen; the back and More buttons float on it (round 44px, a soft backdrop). */}
      <div className="relative -mx-4 -mt-[calc(0.25rem+env(safe-area-inset-top))] [&_[data-bio-cover]]:h-44">
        <BioCover cover={view.cover} />
        <div className="absolute inset-x-4 top-[calc(0.5rem+env(safe-area-inset-top))] flex items-center justify-between" data-testid="phone-detail-header">
          <span className="rounded-full bg-background/50 backdrop-blur-md">
            <PhoneRoundButton label={t("back")} onClick={() => (window.history.length > 1 ? router.back() : router.push("/discover"))} data-testid="phone-detail-back"><ArrowLeft aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
          </span>
          <span className="rounded-full bg-background/50 backdrop-blur-md">{menu}</span>
        </div>
      </div>
      <header className="relative z-10 -mt-12 flex flex-col gap-3">
        <Avatar className="size-20 ring-4 ring-background"><AvatarImage src={view.logo ?? undefined} alt="" /><AvatarFallback className="text-xl font-semibold">{creatorInitials(view.name)}</AvatarFallback></Avatar>
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-semibold tracking-tight break-words">{view.name}</h1>
          {view.line && <p className="text-sm text-muted-foreground break-words">{view.line}</p>}
        </div>
      </header>
    </div>
    <h1 className="sr-only max-lg:hidden">{view.name}</h1>
    <div className="grid gap-5 lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <aside className="space-y-5 lg:sticky lg:top-6" aria-label={t("aboutLabel")}>
        <CreatorSummary view={view} onShare={() => setSharing(true)} />
        <CreatorAbout view={view} />
      </aside>
      <section className="min-w-0 space-y-4" aria-label={t("listingsLabel")}>
        {tabs.length > 2 && <PillRow id={`creator-${tenant}`} label={t("tabsLabel")} className="w-fit max-w-full" items={tabs.map((tab) => ({ id: tab.id, href: tab.href, label: `${t(`tabs.${tab.id}`)} ${tab.count}`, icon: tabIcons[tab.id], active: tab.id === active }))} />}
        <CreatorListings key={active} tenant={tenant} type={active === "all" ? null : active} initial={items} next={next} />
      </section>
    </div>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={t("shareTitle")} />
  </div>;
}
