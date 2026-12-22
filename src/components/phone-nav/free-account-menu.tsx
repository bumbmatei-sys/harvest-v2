/** Harvest-owned composition, no kit code of its own. The unified menu opens the shared account and switcher bottom sheets (phone-header); the earlier menu keeps its full-screen list (profile-block2 head, list-block2 rows through SettingsList, PhoneDetailHeader). Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell, BookOpen, Bookmark, Church, CircleHelp, GraduationCap, LogOut, MessagesSquare, NotebookPen, Plus, Receipt, Palette, ShieldCheck, SlidersHorizontal, Trash2, UserRound } from "lucide-react";
import { ownsMinistry } from "@/lib/ministry-landing";
import type { SwitcherMinistry } from "@/lib/ministry-switcher";
import { signOut as signOutDevice } from "@/lib/sign-out";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { AccountSheet, ProfileAvatar, SwitcherSheet } from "./phone-header";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SettingsList, type SettingsListGroup } from "@/components/settings/settings-list";
import { PhoneDetailHeader } from "./detail-header";
import { PhoneRoundButton } from "./create-button";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toLocaleUpperCase();

/**
 * The free app's profile button. Signed in, the unified menu opens the same "Your account" bottom sheet as the ministry app (navigation reference):
 * the name, Switch ministry, Settings, Customize Home, Notifications, Help and support, and Sign out; everything else is reached from Settings, the
 * app grid and the switcher. The earlier menu (`initial` false) keeps its full-screen list. Signed out, it is a link to sign-in that comes back here.
 */
export function FreeAccountMenu({ signedIn, name, returnTo, initial = true }: { signedIn: boolean; name?: string; returnTo: string; /** The unified menu draws the person's initial; the earlier menu draws the person icon. */ initial?: boolean }) {
  const t = useTranslations("FreeApp"), [busy, setBusy] = useState(false), [open, setOpen] = useState(false), [error, setError] = useState(false), [switching, setSwitching] = useState(false);
  // Which ministry rows to offer: asked once when the menu opens (the list is the person's own memberships). Owners are not offered a second ministry (17 Dec 2026).
  const [places, setPlaces] = useState<SwitcherMinistry[] | null>(null);
  useEffect(() => {
    if (!(open || switching) || !signedIn || places) return;
    let live = true;
    fetch("/api/workspaces", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((list: unknown) => {
      if (live && Array.isArray(list)) setPlaces(list as SwitcherMinistry[]);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [open, switching, signedIn, places]);
  const icon = <UserRound aria-hidden="true" className="size-[18px]" />;
  if (!signedIn) return <PhoneRoundButton asChild label={t("signIn")} data-free-account="">
    <Link href={`/sign-in?next=${encodeURIComponent(returnTo)}`} prefetch={false}>{icon}</Link>
  </PhoneRoundButton>;
  async function signOut() {
    setBusy(true); setError(false);
    try { const result = await signOutDevice(); if (result && !result.error) { window.location.replace("/discover"); return; } } catch { /* stays signed in; the menu stays usable */ }
    setBusy(false); setError(true);
  }
  const ministryRows: SettingsListGroup["rows"] = [
    ...(places && places.length > 0 ? [{ id: "ministry", kind: "link" as const, label: t("ministry"), icon: Church, href: "/" }] : []),
    ...(places && !ownsMinistry(places) ? [{ id: "startMinistry", kind: "link" as const, label: t("startMinistry"), icon: Plus, href: "/workspaces/new" }] : []),
  ];
  // The reference layout (docs/design/settings/settings-reference.html, 18 Dec 2026): You, Your activity and Support, then the account actions. Every row opens a page that exists.
  const groups: SettingsListGroup[] = [
    { id: "you", label: t("groupYou"), rows: [
      { id: "profile", kind: "link", label: t("profile"), icon: UserRound, href: "/account/profile" },
      { id: "appearance", kind: "link", label: t("appearance"), icon: Palette, href: "/account/preferences/appearance" },
      { id: "notifications", kind: "link", label: t("notifications"), icon: Bell, href: "/account/notifications" },
      { id: "preferences", kind: "link", label: t("privacy"), icon: ShieldCheck, href: "/account/preferences" },
      ...ministryRows,
    ] },
    { id: "activity", label: t("groupActivity"), rows: [
      { id: "purchases", kind: "link", label: t("purchases"), icon: Receipt, href: "/account/purchases" },
      { id: "saved", kind: "link", label: t("saved"), icon: Bookmark, href: "/account/saved" },
      { id: "learning", kind: "link", label: t("learning"), icon: GraduationCap, href: "/account/learning" },
      { id: "notes", kind: "link", label: t("notes"), icon: NotebookPen, href: "/account/notes" },
      { id: "communities", kind: "link", label: t("communities"), icon: MessagesSquare, href: "/account/communities" },
    ] },
    { id: "help", label: t("groupSupport"), rows: [
      { id: "helpCentre", kind: "link", label: t("help"), icon: CircleHelp, href: "/account/help" },
      { id: "resources", kind: "link", label: t("resources"), icon: BookOpen, href: "/resources/start" },
      { id: "rights", kind: "link", label: t("responseRights"), icon: SlidersHorizontal, href: "/connect/rights" },
    ] },
    { id: "account", label: t("groupAccount"), rows: [
      { id: "signOut", kind: "open", label: t("signOut"), icon: LogOut, onSelect: () => void signOut(), disabled: busy },
      { id: "delete", kind: "link", label: t("deleteAccount"), icon: Trash2, href: "/account/delete", destructive: true },
    ] },
  ];
  if (initial) return <>
    <PhoneRoundButton plain label={t("account")} data-free-account="" aria-haspopup="dialog" onClick={() => setOpen(true)}>{name ? <ProfileAvatar name={name} size="header" online /> : icon}</PhoneRoundButton>
    <AccountSheet open={open} onClose={() => setOpen(false)} onSwitch={() => { setOpen(false); setSwitching(true); }} name={name || t("personalAccount")} busy={busy} error={error ? t("signOutFailed") : undefined} onSignOut={() => void signOut()} />
    <SwitcherSheet open={switching} onClose={() => setSwitching(false)} name={name ?? ""} ministries={places ?? []} />
  </>;
  return <Sheet open={open} onOpenChange={setOpen}>
    <PhoneRoundButton plain label={t("account")} data-free-account="" onClick={() => setOpen(true)}>{icon}</PhoneRoundButton>
    <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} className="w-full gap-3 pt-0 sm:max-w-none" data-free-account-menu="">
      <SheetTitle className="sr-only">{t("account")}</SheetTitle>
      <PhoneDetailHeader title={t("account")} backLabel={t("menuBack")} onBack={() => setOpen(false)} />
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-col items-center gap-2 pt-1 text-center" data-free-account-profile="">
          <Avatar aria-hidden="true" className="size-16"><AvatarFallback className="bg-accent-sage-soft text-accent-sage text-lg font-semibold">{name ? initials(name) : <UserRound className="size-6" />}</AvatarFallback></Avatar>
          <div className="min-w-0 max-w-full">
            {name && <p className="truncate text-base font-semibold">{name}</p>}
            <p className="text-muted-foreground text-xs">{t("personalAccount")}</p>
          </div>
        </div>
        {error && <p role="alert" className="text-destructive text-center text-xs">{t("signOutFailed")}</p>}
        <SettingsList groups={groups.filter((group) => group.rows.length > 0)} />
      </div>
    </SheetContent>
  </Sheet>;
}
