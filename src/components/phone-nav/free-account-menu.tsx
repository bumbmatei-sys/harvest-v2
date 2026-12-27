/** Harvest-owned composition, no kit code of its own. The unified menu opens the shared account and switcher bottom sheets (phone-header); the earlier menu keeps its full-screen list (profile-block2 head, list-block2 rows through SettingsList, PhoneDetailHeader). Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell, BookOpen, Bookmark, Church, CircleHelp, GraduationCap, LogOut, MessagesSquare, NotebookPen, Plus, Receipt, Palette, ShieldCheck, SlidersHorizontal, Trash2, UserRound } from "lucide-react";
import { ownsMinistry } from "@/lib/ministry-landing";
import { signOut as signOutDevice } from "@/lib/sign-out";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMyPhoto } from "@/hooks/use-my-photo";
import { authClient } from "@/lib/auth-client";
import { AccountSheet, ProfileAvatar, SwitcherSheet } from "./phone-header";
import { ClosingMinistriesProvider } from "@/components/ministry-closing/closing-ministries";
import { useMyMinistries } from "./use-my-ministries";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SettingsList, type SettingsListGroup } from "@/components/settings/settings-list";
import { PhoneDetailHeader } from "./detail-header";
import { PhoneRoundButton } from "./create-button";
import { initials } from "@/lib/initials";


/**
 * The free app's profile button. Signed in, the unified menu opens the "Your account" bottom sheet (phone-header): the person and their ministries,
 * Settings, Customize Home, Notifications, Help and support, and Sign out; everything else is reached from Settings and the app grid. The earlier menu (`initial` false) keeps its full-screen list. Signed out, it is a link to sign-in that comes back here.
 */
export function FreeAccountMenu({ signedIn, name, returnTo, initial = true, notes = false, home = false, button = true, open: held, onOpenChange }: { /** The Notes screen is open here; otherwise it has no row. */ notes?: boolean; /** The personal Home: the header's picture and title open the sheet, which leaves out the rows Home has buttons for. */ home?: boolean; button?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void; signedIn: boolean; name?: string; returnTo: string; /** The unified menu draws the person's initial; the earlier menu draws the person icon. */ initial?: boolean }) {
  const photo = useMyPhoto();
  const t = useTranslations("FreeApp"), [busy, setBusy] = useState(false), [own, setOwn] = useState(false), [switching, setSwitching] = useState(false), [error, setError] = useState(false), [email, setEmail] = useState("");
  // The header may hold the sheet open itself (its picture or title opens it); else the button here does.
  const open = held ?? own, setOpen = (next: boolean) => { setOwn(next); onOpenChange?.(next); };
  // Which ministries to list and whether to offer starting one: asked once, when the sheet first opens. Owners are not offered a second ministry (17 Dec 2026).
  const { ministries: places, closing, failed, retry } = useMyMinistries((open || switching) && signedIn);
  useEffect(() => {
    if (!open || !signedIn || !initial || email) return;
    let live = true;
    void authClient.getSession().then((result) => { if (live) setEmail(result.data?.user.email ?? ""); }).catch(() => undefined);
    return () => { live = false; };
  }, [open, signedIn, initial, email]);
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
      { id: "appearance", kind: "link", label: t("appearance"), icon: Palette, href: "/account/profile?settings=appearance" },
      { id: "notifications", kind: "link", label: t("notifications"), icon: Bell, href: "/account/notifications" },
      { id: "preferences", kind: "link", label: t("privacy"), icon: ShieldCheck, href: "/account/preferences" },
      ...ministryRows,
    ] },
    { id: "activity", label: t("groupActivity"), rows: [
      { id: "purchases", kind: "link", label: t("purchases"), icon: Receipt, href: "/account/purchases" },
      { id: "saved", kind: "link", label: t("saved"), icon: Bookmark, href: "/account/saved" },
      { id: "learning", kind: "link", label: t("learning"), icon: GraduationCap, href: "/account/learning" },
      ...(notes ? [{ id: "notes", kind: "link" as const, label: t("notes"), icon: NotebookPen, href: "/account/notes" }] : []),
      { id: "communities", kind: "link", label: t("communities"), icon: MessagesSquare, href: "/account/communities" },
    ] },
    { id: "help", label: t("groupSupport"), rows: [
      { id: "helpCentre", kind: "link", label: t("help"), icon: CircleHelp, href: "/account/help", settings: "help" },
      { id: "resources", kind: "link", label: t("resources"), icon: BookOpen, href: "/resources/start" },
      { id: "rights", kind: "link", label: t("responseRights"), icon: SlidersHorizontal, href: "/connect/rights" },
    ] },
    { id: "account", label: t("groupAccount"), rows: [
      { id: "signOut", kind: "open", label: t("signOut"), icon: LogOut, onSelect: () => void signOut(), disabled: busy },
      { id: "delete", kind: "link", label: t("deleteAccount"), icon: Trash2, href: "/account/delete", destructive: true },
    ] },
  ];
  if (initial) return <>
    {button && <PhoneRoundButton plain label={t("account")} data-free-account="" aria-haspopup="dialog" onClick={() => setOpen(true)}>{name ? <ProfileAvatar name={name} size="header" online /> : icon}</PhoneRoundButton>}
    <ClosingMinistriesProvider value={closing}>
      <AccountSheet open={open} onClose={() => setOpen(false)} onSwitch={() => { setOpen(false); setSwitching(true); }} name={name || t("personalAccount")} email={email} places={{ ministries: places, failed, onRetry: retry }} home={home} busy={busy} error={error ? t("signOutFailed") : undefined} onSignOut={() => void signOut()} />
      <SwitcherSheet open={switching} onClose={() => setSwitching(false)} name={name ?? ""} ministries={places} failed={failed} onRetry={retry} />
    </ClosingMinistriesProvider>
  </>;
  return <Sheet open={open} onOpenChange={setOpen}>
    <PhoneRoundButton plain label={t("account")} data-free-account="" onClick={() => setOpen(true)}>{icon}</PhoneRoundButton>
    <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} className="w-full gap-3 pt-0 sm:max-w-none" data-free-account-menu="">
      <SheetTitle className="sr-only">{t("account")}</SheetTitle>
      <PhoneDetailHeader title={t("account")} backLabel={t("menuBack")} onBack={() => setOpen(false)} />
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-col items-center gap-2 pt-1 text-center" data-free-account-profile="">
          <Avatar aria-hidden="true" className="size-16">{photo && <AvatarImage src={photo} alt="" className="object-cover" />}<AvatarFallback className="bg-accent-sage-soft text-accent-sage text-lg font-semibold">{name ? initials(name) : <UserRound className="size-6" />}</AvatarFallback></Avatar>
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
