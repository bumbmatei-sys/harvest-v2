/** Derived from Shadcn UI Kit item dropdown-menu3 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M20, reused 2026-12-11). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDownIcon, ClipboardListIcon, LinkIcon, LogOutIcon, ScrollTextIcon, UsersIcon } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import UserAvatar from "@/components/user-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { copyText } from "@/lib/copy-text";
import { notify } from "@/lib/toast";

/**
 * The community menu on phones (Eden 21): the community's name with a small chevron opens it. Members, Copy link (the community's own page address),
 * Community rules, Your answers and, for everyone but the owner, Leave community in the destructive colour behind the shared ConfirmDialog. Leaving uses
 * the existing leave route, which checks membership and refuses the owner again. Who is here now sits under the name (`here`).
 */
export function CommunityMenu({ slug, base, link, name, here, canLeave = false }: {
  slug: string; base: string; /** The community page address (built on the server from the configured app address); none while the community is not published (its public page is not found). */ link?: string;
  name: string; here?: React.ReactNode; /** Active members other than the owner (the server refuses the owner either way). */ canLeave?: boolean;
}) {
  const t = useTranslations("CommunityExtras");
  const [leaving, setLeaving] = useState(false), router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  async function copy() {
    if (!link) return;
    const result = await copyText(link);
    if (result === "failed") notify.error(t("copyFailed")); else notify.success(t("copied"));
  }
  async function leave() {
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/leave`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    if (!response?.ok) return t("leaveFailed");
    router.replace("/account/communities");
    router.refresh();
  }
  const item = "min-h-11 gap-3 rounded-xl px-3 text-sm";
  return <>
    <DropdownMenu modal={false}>
      <div className="flex min-w-0 items-center gap-2.5">
        <UserAvatar name={name} className="size-9 rounded-lg [&_[data-slot=avatar-fallback]]:rounded-lg [&_[data-slot=avatar-fallback]]:border [&_[data-slot=avatar-fallback]]:bg-card [&_[data-slot=avatar-fallback]]:text-xs [&_[data-slot=avatar-fallback]]:font-semibold" />
        <div className="grid min-w-0">
          <h1 className="min-w-0">
            <DropdownMenuTrigger asChild>
              <button ref={trigger} type="button" data-community-menu="" className="-my-1.5 flex min-h-11 max-w-full min-w-0 items-center gap-1 rounded-md text-start text-base font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <span className="truncate">{name}</span>
                <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="sr-only">{t("menu")}</span>
              </button>
            </DropdownMenuTrigger>
          </h1>
          {here}
        </div>
      </div>
      <DropdownMenuContent align="start" sideOffset={4} collisionPadding={8} className="w-max min-w-52 rounded-2xl p-1.5">
        <DropdownMenuItem asChild className={item}>
          <Link href={`${base}/members`} prefetch={false}><UsersIcon aria-hidden="true" className="opacity-60" size={16} />{t("members")}</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {link && <DropdownMenuItem className={item} onSelect={() => void copy()} data-community-copy="">
          <LinkIcon aria-hidden="true" className="opacity-60" size={16} />
          {t("copyLink")}
        </DropdownMenuItem>}
        <DropdownMenuItem asChild className={item}>
          <Link href={`${base}/about`} prefetch={false}><ScrollTextIcon aria-hidden="true" className="opacity-60" size={16} />{t("rules")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={item}>
          <Link href={`/communities/${encodeURIComponent(slug)}/answers`} prefetch={false}><ClipboardListIcon aria-hidden="true" className="opacity-60" size={16} />{t("answers")}</Link>
        </DropdownMenuItem>
        {canLeave && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" className={item} onSelect={() => setLeaving(true)} data-community-leave="">
            <LogOutIcon aria-hidden="true" size={16} />{t("leave")}
          </DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
    {canLeave && <ConfirmDialog open={leaving} onOpenChange={setLeaving} tone="destructive" title={t("leaveTitle", { name })} description={t("leaveBody")}
      cancelLabel={t("cancel")} confirmLabel={t("leave")} onConfirm={leave} returnFocusRef={trigger} />}
  </>;
}
