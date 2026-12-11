/** Derived from Shadcn UI Kit item dropdown-menu3 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M20, reused 2026-12-11). Kit code; local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ClipboardListIcon, EllipsisIcon, LinkIcon, ScrollTextIcon, UsersIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { copyText } from "@/lib/copy-text";
import { notify } from "@/lib/toast";

/**
 * The community's More menu on phones (Eden 21): Members, Copy link (the community's own page address), Community rules and Your answers. The
 * personal invite link, Support and Leave are not here: a member's own invite link needs the server, and the founder list keeps the menu to what exists.
 */
export function CommunityMenu({ slug, base, link }: { slug: string; base: string; /** The community page address (built on the server from the configured app address). */ link: string }) {
  const t = useTranslations("CommunityExtras");
  async function copy() {
    const result = await copyText(link);
    if (result === "failed") notify.error(t("copyFailed")); else notify.success(t("copied"));
  }
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("menu")} data-community-menu="">
          <EllipsisIcon aria-hidden="true" className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="min-w-56 rounded-2xl p-1.5">
        <DropdownMenuItem asChild className="min-h-11 gap-3 text-base">
          <Link href={`${base}/members`} prefetch={false}><UsersIcon aria-hidden="true" className="opacity-60" size={16} />{t("members")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-11 gap-3 text-base" onSelect={() => void copy()} data-community-copy="">
          <LinkIcon aria-hidden="true" className="opacity-60" size={16} />
          {t("copyLink")}
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="min-h-11 gap-3 text-base">
          <Link href={`${base}/about`} prefetch={false}><ScrollTextIcon aria-hidden="true" className="opacity-60" size={16} />{t("rules")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="min-h-11 gap-3 text-base">
          <Link href={`/communities/${encodeURIComponent(slug)}/answers`} prefetch={false}><ClipboardListIcon aria-hidden="true" className="opacity-60" size={16} />{t("answers")}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
