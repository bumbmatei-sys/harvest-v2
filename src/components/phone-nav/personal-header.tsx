"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, ChevronDown } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { SwitcherMinistry } from "@/lib/ministry-switcher";
import { cn } from "@/lib/utils";
import { FreeAccountMenu } from "./free-account-menu";
import { SwitcherSheet } from "./phone-header";

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "?";

/**
 * The personal app's top bar (founder's navigation reference): Home shows the person's mark, "Personal" and a chevron; every other screen its title with a chevron; both open
 * the same switcher sheet as the ministry's (Personal, the person's ministries, Start a ministry). The bell opens the notifications screen; the avatar the account menu
 * (the personal account's real rows). Signed out there is no account to switch: the title stays plain and the avatar is the sign-in link.
 */
export function PersonalHeaderRow({ home, title, name, signedIn, returnTo }: { home: boolean; title: string; name?: string; signedIn: boolean; returnTo: string }) {
  const t = useTranslations("ComponentsAppShell"), free = useTranslations("FreeApp");
  const [open, setOpen] = useState(false), [ministries, setMinistries] = useState<SwitcherMinistry[]>([]);
  // The person's own memberships, asked once when the switcher first opens.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!open || !signedIn || asked) return;
    let live = true;
    fetch("/api/workspaces", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((list: unknown) => { if (live && Array.isArray(list)) { setMinistries(list as SwitcherMinistry[]); setAsked(true); } }).catch(() => undefined);
    return () => { live = false; };
  }, [open, signedIn, asked]);
  const label = home ? t("phoneSwitcherPersonal") : title;
  const body = <>
    {home && <Avatar aria-hidden="true" className="size-[30px] bg-[var(--hv-avatar)] text-xs font-semibold"><AvatarFallback className="bg-transparent uppercase">{initialsOf(name ?? "")}</AvatarFallback></Avatar>}
    <span data-phone-destination="" className={cn("min-w-0 truncate tracking-[-0.65px]", home ? "text-[17px] font-semibold" : "text-[21px] font-[650]")}>{label}</span>
    {signedIn && <><ChevronDown aria-hidden="true" className="size-4 shrink-0 text-[var(--hv-tab)]" /><span className="sr-only">, {t("phoneSwitchAccountHint")}</span></>}
  </>;
  return <div data-phone-header-row="" className="flex w-full items-center gap-2.5 lg:hidden">
    {signedIn
      ? <button type="button" data-phone-identity="" onClick={() => setOpen(true)} aria-haspopup="dialog" className="relative flex min-h-11 min-w-0 max-w-[78%] items-center gap-2 rounded-[12px] text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{body}</button>
      : <div className="flex min-h-11 min-w-0 items-center gap-2">{body}</div>}
    <div className="ms-auto flex shrink-0 items-center gap-1.5">
      {signedIn && <Link href="/account/notifications" prefetch={false} aria-label={free("notifications")} data-phone-notifications="" className="relative grid size-11 place-items-center rounded-full text-[var(--hv-tab-active)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Bell aria-hidden="true" className="size-[21px] stroke-[1.75]" /></Link>}
      <div data-phone-account="" className="flex"><FreeAccountMenu signedIn={signedIn} name={name} returnTo={returnTo} /></div>
    </div>
    {signedIn && <SwitcherSheet open={open} onClose={() => setOpen(false)} name={name ?? ""} ministries={ministries} selected={undefined} />}
  </div>;
}
