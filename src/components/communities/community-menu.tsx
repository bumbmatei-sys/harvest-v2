/** Derived from Shadcn UI Kit item dropdown-menu3 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M20, reused 2026-12-11). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDownIcon, ClipboardListIcon, LinkIcon, LogOutIcon, RefreshCwIcon, ScrollTextIcon, UsersIcon } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import UserAvatar from "@/components/user-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { copyFetchedText, copyText } from "@/lib/copy-text";
import { notify } from "@/lib/toast";
import { rememberCommunityReturn, useCommunityReturn } from "@/components/communities/community-return";

/**
 * The community menu on phones (Eden 21): the community's name with a small chevron opens it. Members, Copy link (the community's own page address),
 * Community rules, Your answers and, for everyone but the owner, Leave community in the destructive colour behind the shared ConfirmDialog. Leaving uses
 * the existing leave route, which checks membership and refuses the owner again. Who is here now sits under the name (`here`).
 * M20: while the owners have member invite links on (`invite`), Copy invite link takes the member's own link from the server and copies it, with how many
 * people joined through it beside it once known, and Reset invite link (behind the shared ConfirmDialog) replaces it; Copy link stays for everyone else.
 */
export function CommunityMenu({ slug, base, link, name, here, canLeave = false, invite = false }: { /** M20: the owners turned member invite links on. */ invite?: boolean;
  slug: string; base: string; /** The community page address (built on the server from the configured app address); none while the community is not published (its public page is not found). */ link?: string;
  name: string; here?: React.ReactNode; /** Active members other than the owner (the server refuses the owner either way). */ canLeave?: boolean;
}) {
  const t = useTranslations("CommunityExtras");
  const [leaving, setLeaving] = useState(false), router = useRouter(), back = useCommunityReturn(slug);
  const [resetting, setResetting] = useState(false), [invites, setInvites] = useState<{ on: boolean; count: number | null }>({ on: invite, count: null });
  const trigger = useRef<HTMLButtonElement>(null);
  const endpoint = `/api/communities/${encodeURIComponent(slug)}/member-invite`;
  /** Gets (POST) or replaces (PUT) the member's own link. A 409 means the owners turned member links off since the page loaded. */
  async function inviteLink(method: "POST" | "PUT") {
    const response = await fetch(endpoint, { method });
    if (response.status === 409) setInvites({ on: false, count: null });
    if (!response.ok) throw new Error(response.status === 409 ? "off" : response.status === 429 ? "slow" : "failed");
    const result = await response.json() as { url: string; count: number };
    setInvites({ on: true, count: result.count });
    return result.url;
  }
  const inviteError = (error: unknown) => t(error instanceof Error && error.message === "off" ? "inviteOff" : error instanceof Error && error.message === "slow" ? "inviteSlow" : "copyFailed");
  async function copyInvite() {
    try {
      const result = await copyFetchedText(inviteLink("POST"));
      if (result === "failed") notify.error(t("copyFailed")); else notify.success(t("inviteCopied"));
    } catch (error) { notify.error(inviteError(error)); }
  }
  async function resetInvite() {
    try {
      const url = await inviteLink("PUT");
      notify.success(t((await copyText(url)) === "copied" ? "inviteResetCopied" : "inviteReset"));
    } catch (error) { return inviteError(error); }
  }
  async function copy() {
    if (!link) return;
    const result = await copyText(link);
    if (result === "failed") notify.error(t("copyFailed")); else notify.success(t("copied"));
  }
  async function leave() {
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/leave`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    if (!response?.ok) return t("leaveFailed");
    rememberCommunityReturn(slug, null);
    router.replace(back.href);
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
        {invites.on ? <>
          <DropdownMenuItem className={item} onSelect={() => void copyInvite()} data-community-invite="">
            <LinkIcon aria-hidden="true" className="opacity-60" size={16} />
            {t("copyInvite")}
            {invites.count !== null && <span className="ms-auto ps-3 text-xs text-muted-foreground tabular-nums" data-invite-count="">{t("inviteCount", { count: invites.count })}</span>}
          </DropdownMenuItem>
          <DropdownMenuItem className={item} onSelect={() => setResetting(true)} data-community-invite-reset="">
            <RefreshCwIcon aria-hidden="true" className="opacity-60" size={16} />
            {t("resetInvite")}
          </DropdownMenuItem>
        </> : link && <DropdownMenuItem className={item} onSelect={() => void copy()} data-community-copy="">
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
    {invites.on && <ConfirmDialog open={resetting} onOpenChange={setResetting} tone="neutral" title={t("resetInviteTitle")} description={t("resetInviteBody")}
      cancelLabel={t("cancel")} confirmLabel={t("resetInviteConfirm")} onConfirm={resetInvite} returnFocusRef={trigger} />}
    {canLeave && <ConfirmDialog open={leaving} onOpenChange={setLeaving} tone="destructive" title={t("leaveTitle", { name })} description={t("leaveBody")}
      cancelLabel={t("cancel")} confirmLabel={t("leave")} onConfirm={leave} returnFocusRef={trigger} />}
  </>;
}
