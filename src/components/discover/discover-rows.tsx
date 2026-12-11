/** Derived from Shadcn UI Kit item list-block16 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3b), as in home-recent.tsx; the community tile is avatar5 (free, approved 2026-12-03), as in community-shortcuts.tsx. Local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bookmark, BookmarkCheck } from "lucide-react";

import { listingPrice, saveKey } from "@/lib/discover-ui";
import { useListingHref } from "./item-href";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ListingCoverFallback, type ListingCardItem } from "./listing-card";

export type DiscoverRowItem = ListingCardItem & { priceCents?: number | null; currency?: string | null };
/** What a row needs to show and change the viewer's save: their saved set, the toggle, and where a signed-out visitor signs in. */
export type SaveControl = { saved: ReadonlySet<string>; signedIn: boolean; signInHref: string; onToggle: (item: DiscoverRowItem) => void };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toLocaleUpperCase();
const admissionKeys = ["open", "apply", "invite", "entitlement"] as const;
// The row is one link: the title's ::after covers the whole row (the kit's stretched link), and the bookmark sits above it.
const stretched = "outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50";

/**
 * The viewer's saves for a list of rows: the saved set (from the server's keys), the toggle (marked at once, undone when the save fails) and whether the
 * last save failed. Shared by Discover and the creator page; saves go through the existing /api/discover/saves.
 */
export function useSaveControl(savedKeys: readonly string[], signedIn: boolean, signInHref: string): { control: SaveControl; failed: boolean } {
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set(savedKeys)), [failed, setFailed] = useState(false);
  async function toggle(item: DiscoverRowItem) {
    const key = saveKey(item), on = !saved.has(key);
    const flip = (value: boolean) => setSaved((current) => { const next = new Set(current); if (value) next.add(key); else next.delete(key); return next; });
    flip(on); setFailed(false);
    try {
      const response = await fetch("/api/discover/saves", { method: on ? "POST" : "DELETE", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ type: item.type, id: item.id }) });
      if (!response.ok) throw new Error("SAVE");
    } catch { flip(!on); setFailed(true); }
  }
  return { control: { saved, signedIn, signInHref, onToggle: (item) => void toggle(item) }, failed };
}

/** The bookmark of one row (prototype `pa-save-product`): a toggle for a signed-in person, a sign-in link for a visitor. 44px. */
export function SaveToggle({ item, control }: { item: DiscoverRowItem; control: SaveControl }) {
  const t = useTranslations("DiscoverScreens.phone"), on = control.saved.has(saveKey(item));
  const className = "relative z-10 size-11 shrink-0 rounded-full text-muted-foreground hover:text-foreground";
  if (!control.signedIn) return <Button asChild variant="ghost" size="icon" className={className}>
    <Link href={control.signInHref} prefetch={false} aria-label={t("signInToSave", { name: item.name })}><Bookmark aria-hidden="true" className="size-[18px]" /></Link>
  </Button>;
  return <Button type="button" variant="ghost" size="icon" aria-pressed={on} aria-label={t("save", { name: item.name })} data-discover-save="" className={cn(className, on && "text-foreground")}
    onClick={() => control.onToggle(item)}>
    {on ? <BookmarkCheck aria-hidden="true" className="size-[18px]" /> : <Bookmark aria-hidden="true" className="size-[18px]" />}
  </Button>;
}

/**
 * "Find your people" (prototype PersonalConnect `cards(true)`): one card per community with its 56px picture tile (the initials on the accent fill
 * when it has none), the name, "N members" from 5 active members or else how to join, two lines of description and the bookmark where the prototype has its arrow. The row opens the public page.
 */
export function CommunityRows({ items, control }: { items: readonly DiscoverRowItem[]; control?: SaveControl }) {
  const t = useTranslations("DiscoverScreens"), hrefOf = useListingHref();
  return <ItemGroup className="gap-2.5" data-discover-people="">
    {items.map((item, index) => {
      const tone = sectionAccentClasses[sectionAccent(index)];
      const admission = item.admission?.find((a): a is typeof admissionKeys[number] => (admissionKeys as readonly string[]).includes(a));
      return <div key={saveKey(item)} role="listitem">
        <Item variant="outline" className="relative flex-nowrap gap-3 rounded-2xl bg-card px-3 py-3 shadow-soft! [a]:hover:bg-accent/50" data-discover-row="community">
          <ItemMedia>
            <Avatar aria-hidden="true" className="size-14 rounded-[13px]">
              {item.coverUrl && <AvatarImage src={item.coverUrl} alt="" className="object-cover" data-community-picture="" />}
              <AvatarFallback className={cn("rounded-[13px] text-base font-semibold", tone.soft, tone.icon)}>{initials(item.name)}</AvatarFallback>
            </Avatar>
          </ItemMedia>
          <ItemContent className="min-w-0 gap-0.5">
            <ItemTitle className="w-full text-[15px] leading-snug"><Link href={hrefOf(item)} prefetch={false} className={stretched}>
              <span className="line-clamp-2 break-words">{item.name}</span></Link></ItemTitle>
            {item.memberCount ? <p className="text-xs text-muted-foreground">{t("members", { count: item.memberCount })}</p>
              : admission && <p className="text-xs text-muted-foreground">{t(`admission.${admission}`)}</p>}
            {item.summary && <ItemDescription className="line-clamp-2 text-xs break-words">{item.summary}</ItemDescription>}
          </ItemContent>
          {control && <ItemActions><SaveToggle item={item} control={control} /></ItemActions>}
        </Item>
      </div>;
    })}
  </ItemGroup>;
}

/**
 * "Made for your growth" (prototype `productList`): one card of divided rows, each with a rounded cover (the listing's pattern when it has no picture),
 * the type, the name, the price ("Free" or the list price) and the bookmark. The row opens the public page.
 */
export function ProductRows({ items, control }: { items: readonly DiscoverRowItem[]; control?: SaveControl }) {
  const t = useTranslations("DiscoverScreens"), hrefOf = useListingHref();
  return <Card className="gap-0 rounded-2xl py-0" data-discover-growth="">
    <CardContent className="px-0">
      <ItemGroup className="gap-0">
        {items.map((item) => <div key={saveKey(item)} role="listitem" className="border-b last:border-b-0">
          <Item size="sm" className="relative flex-nowrap gap-3 rounded-none border-0 py-3 pr-2 pl-3" data-discover-row={item.type}>
            <ItemMedia>
              <span aria-hidden="true" className="relative block h-[60px] w-14 overflow-hidden rounded-xl bg-muted [&_span]:inset-0 [&_span]:m-auto [&_span]:bg-transparent [&_span]:shadow-none">
                {item.coverUrl
                  // eslint-disable-next-line @next/next/no-img-element -- a same-origin file route: no remote image and no optimizer
                  ? <img src={item.coverUrl} alt="" className="size-full object-cover" loading="lazy" />
                  : <ListingCoverFallback item={item} />}
              </span>
            </ItemMedia>
            <ItemContent className="min-w-0 gap-0.5">
              <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">{t(`phone.typeLabel.${item.type === "course" ? "course" : "product"}`)}</span>
              <ItemTitle className="w-full text-[15px] leading-snug"><Link href={hrefOf(item)} prefetch={false} className={stretched}>
                <span className="line-clamp-2 break-words">{item.name}</span></Link></ItemTitle>
              <ItemDescription className="text-xs">{listingPrice(item, t("free")) ?? t("paid")}</ItemDescription>
            </ItemContent>
            {control && <ItemActions><SaveToggle item={item} control={control} /></ItemActions>}
          </Item>
        </div>)}
      </ItemGroup>
    </CardContent>
  </Card>;
}
