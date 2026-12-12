/** Harvest-owned composition, no kit code of its own: the round buttons are button-group15's PhoneRoundButton (approved 2026-12-01), the compact page pills take ChipRow's look (product-list5, approved 2026-11-27) and the More menu is the shared DropdownMenu. Layout from the founder's reader reference (12 Dec 2026). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Ellipsis, Globe, Search, Type } from "lucide-react";
import { resolveFreePhoneNavigation } from "@/lib/navigation";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** The round buttons take the reading page's colours (`--reading-*`, set by the reader). */
export const onPage = "text-[var(--reading-fg,var(--foreground))] before:border-[var(--reading-border,var(--border))] before:bg-[var(--reading-surface,var(--card))] hover:before:bg-[var(--reading-border,var(--accent))]";

/* Narrow phones (under 390px): smaller pill text and padding and no globe on the translation pill, so the row fits down to 320px; the pills scroll
   sideways inside their own group rather than ever running under the round buttons. */
const pillLabel = { read: "pillRead", plans: "pillPlans", bookmarks: "pillSaved" } as const;
/**
 * The compact page pills (founder, 12 Dec 2026): ChipRow's look (product-list5, the open pill's soft grey fill) drawn 32px tall on a ::before inside a
 * 44px link, so the row stays compact and every pill keeps a full tap height. The links are the free app's Bible pages (`freeTabs`): Read, Plans
 * (Coming soon until reading plans exist) and Saved, which sends a visitor through sign-in.
 */
function ReaderPills({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("Bible");
  const items = resolveFreePhoneNavigation({ tab: "bible", page: "read", signedIn }).nav.section?.items ?? [];
  return <nav aria-label={t("biblePages")} className="flex min-w-0 items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-reader-pills="">
    {items.map((item) => <Link key={item.id} href={item.href} prefetch={false} aria-current={item.active ? "page" : undefined} data-reader-pill={item.id}
      className={cn("relative isolate flex h-11 shrink-0 items-center px-2.5 text-[13px] font-medium outline-none max-[389px]:px-2 max-[389px]:text-xs max-[339px]:px-1.5",
        "before:absolute before:inset-x-0.5 before:inset-y-1.5 before:-z-10 before:rounded-full before:border before:border-[var(--reading-border,var(--border))] before:content-['']",
        "focus-visible:before:ring-[3px] focus-visible:before:ring-ring/50",
        item.active ? "before:bg-[color-mix(in_srgb,var(--reading-fg,var(--foreground))_10%,transparent)]" : "text-[var(--reading-muted,var(--muted-foreground))] hover:text-[var(--reading-fg,var(--foreground))]")}>
      {t(pillLabel[item.id as keyof typeof pillLabel] ?? "pillRead")}
    </Link>)}
  </nav>;
}

/**
 * The reader's top row: the Read, Plans and Saved pills on the left, then on the right the Bible search, the More menu (Fonts and settings) and the
 * translation pill with the version's short name. No page title and no audio (founder, 12 Dec 2026).
 */
export function ReaderToolbar({ version, searchHref, versionsHref, signedIn, onSettings }: {
  version: string; searchHref: string; versionsHref: string; signedIn: boolean; onSettings: () => void;
}) {
  const t = useTranslations("Bible");
  return <div className="flex items-center gap-1 pt-2 pb-3 max-[389px]:gap-0.5 max-[339px]:gap-0 lg:pt-0" data-reader-toolbar="">
    <ReaderPills signedIn={signedIn} />
    <div className="ms-auto flex shrink-0 items-center">
      <PhoneRoundButton asChild label={t("search")} className={onPage}><Link href={searchHref} prefetch={false} data-reader-search=""><Search aria-hidden="true" className="size-[18px]" /></Link></PhoneRoundButton>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")} className={onPage} data-reader-more=""><Ellipsis aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          <DropdownMenuItem className="min-h-11 gap-3" onSelect={onSettings}><Type aria-hidden="true" />{t("fontsAndSettings")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button asChild variant="ghost" className={cn("ms-1 h-11 gap-1 rounded-full border px-2.5 font-semibold shadow-none max-[389px]:ms-0.5 max-[389px]:px-3 max-[339px]:ms-0 max-[339px]:px-2.5", "border-[var(--reading-border,var(--border))] bg-[var(--reading-surface,var(--card))] text-[var(--reading-fg,var(--foreground))] hover:bg-[var(--reading-border,var(--accent))] hover:text-[var(--reading-fg,var(--foreground))]")}>
        <Link href={versionsHref} prefetch={false} aria-label={t("versionPill", { version })} data-reader-version=""><Globe aria-hidden="true" className="size-4 max-[389px]:hidden" />{version}</Link>
      </Button>
    </div>
  </div>;
}
