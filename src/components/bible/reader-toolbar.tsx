/** Harvest-owned composition, no kit code of its own: the round buttons are button-group15's PhoneRoundButton (approved 2026-12-01) and the More menu the shared DropdownMenu. Layout from the founder's reader reference (12 Dec 2026). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bookmark, Ellipsis, Globe, Search, Type } from "lucide-react";
import { FreeAccountMenu } from "@/components/phone-nav/free-account-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** The round buttons take the reading page's colours (`--reading-*`, set by the reader). */
export const onPage = "text-[var(--reading-fg,var(--foreground))] before:border-[var(--reading-border,var(--border))] before:bg-[var(--reading-surface,var(--card))] hover:before:bg-[var(--reading-border,var(--accent))]";

/**
 * The reader's top row: the profile button on phones, then on the right the Bible search, the More menu (Fonts and settings, Saved verses) and the
 * translation pill with the version's short name. No page title and no audio (founder, 12 Dec 2026).
 */
export function ReaderToolbar({ version, searchHref, versionsHref, signedIn, name, returnTo, onSettings }: {
  version: string; searchHref: string; versionsHref: string; signedIn: boolean; name?: string; returnTo: string; onSettings: () => void;
}) {
  const t = useTranslations("Bible");
  return <div className="flex items-center gap-1.5 pt-2 pb-4 lg:pt-0" data-reader-toolbar="">
    <div className="lg:hidden"><FreeAccountMenu signedIn={signedIn} name={name} returnTo={returnTo} /></div>
    <div className="ms-auto flex items-center gap-1">
      <PhoneRoundButton asChild label={t("search")} className={onPage}><Link href={searchHref} prefetch={false} data-reader-search=""><Search aria-hidden="true" className="size-[18px]" /></Link></PhoneRoundButton>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")} className={onPage} data-reader-more=""><Ellipsis aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          <DropdownMenuItem className="min-h-11 gap-3" onSelect={onSettings}><Type aria-hidden="true" />{t("fontsAndSettings")}</DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11 gap-3"><Link href={signedIn ? "/account/bible/saved" : `/sign-in?next=${encodeURIComponent("/account/bible/saved")}`} prefetch={false}><Bookmark aria-hidden="true" />{t("savedVerses")}</Link></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button asChild variant="ghost" className={cn("ms-0.5 h-11 gap-1.5 rounded-full border px-4 font-semibold shadow-none", "border-[var(--reading-border,var(--border))] bg-[var(--reading-surface,var(--card))] text-[var(--reading-fg,var(--foreground))] hover:bg-[var(--reading-border,var(--accent))] hover:text-[var(--reading-fg,var(--foreground))]")}>
        <Link href={versionsHref} prefetch={false} aria-label={t("versionPill", { version })} data-reader-version=""><Globe aria-hidden="true" className="size-4" />{version}</Link>
      </Button>
    </div>
  </div>;
}
