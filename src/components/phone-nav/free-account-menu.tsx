"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogOut, MessagesSquare, UserRound } from "lucide-react";
import { signOut as signOutDevice } from "@/lib/sign-out";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "./create-button";

/**
 * The free app's top-left round profile button (prototype `circle('user-round')`; button-group15 through PhoneRoundButton, approved 2026-12-01). Signed
 * in, it opens the account menu (the shared DropdownMenu, as the ministry shell's account menu): profile, communities and sign out. Signed out, it is
 * a link to sign-in that comes back to this screen.
 */
export function FreeAccountMenu({ signedIn, name, returnTo }: { signedIn: boolean; name?: string; returnTo: string }) {
  const t = useTranslations("FreeApp"), [busy, setBusy] = useState(false);
  const icon = <UserRound aria-hidden="true" className="size-[18px]" />;
  if (!signedIn) return <PhoneRoundButton asChild label={t("signIn")} data-free-account="">
    <Link href={`/sign-in?next=${encodeURIComponent(returnTo)}`} prefetch={false}>{icon}</Link>
  </PhoneRoundButton>;
  async function signOut() {
    setBusy(true);
    try { const result = await signOutDevice(); if (result && !result.error) { window.location.replace("/discover"); return; } } catch { /* stays signed in; the menu stays usable */ }
    setBusy(false);
  }
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("account")} data-free-account="" disabled={busy}>{icon}</PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent side="bottom" align="start" collisionPadding={8} className="w-64 max-w-[calc(100vw-1rem)] rounded-[12px]">
      {name && <><DropdownMenuLabel className="truncate text-sm font-medium">{name}</DropdownMenuLabel><DropdownMenuSeparator /></>}
      <DropdownMenuItem asChild className="min-h-11"><Link href="/account/profile" prefetch={false}><UserRound aria-hidden="true" />{t("profile")}</Link></DropdownMenuItem>
      <DropdownMenuItem asChild className="min-h-11"><Link href="/account/communities" prefetch={false}><MessagesSquare aria-hidden="true" />{t("communities")}</Link></DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => void signOut()}><LogOut aria-hidden="true" />{t("signOut")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
