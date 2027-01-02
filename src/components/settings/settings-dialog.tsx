/** Layout and behaviour modelled on bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): components/settings-dialog.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { SignInAgainLine, SignInAgainOnce } from "@/components/sign-in-again";
import { useRouter } from "next/navigation";
import { useCallback, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { phoneSettingsQuery, settingsHome, type SettingsContext, type SettingsSection, type SettingsSectionId } from "@/lib/settings-sections";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useBackLayer } from "@/hooks/use-back-layer";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SettingsUnsaved } from "@/components/settings/settings-unsaved";
import { SettingsSearch, SettingsSideResults } from "@/components/settings/settings-search";
import { Input } from "@/components/ui/input";
import { SettingsViewTabs } from "@/components/settings/settings-view-tabs";
import { BlockedScreen } from "@/components/settings/blocked-screen";
import { DevicesScreen } from "@/components/settings/devices-screen";
import { DataPanel, ModulesPanel, NotificationsPanel, PersonalDataScreen, PersonalLinksPanel, PrivacyPanel, SecurityPanel } from "@/components/settings/settings-more-panels";
import { navEntries, visibleTo } from "@/lib/navigation";
import { ChurchProfileScreen } from "@/components/settings/screens/church-screen";
import { MinistryListingScreen } from "@/components/settings/screens/listing-screen";
import { SettingsHome, useRootRows } from "@/components/settings/settings-home";
import { cn } from "@/lib/utils";
import { ReferenceChrome } from "@/components/settings/settings-list";
import { SettingsHeader } from "@/components/settings/settings-header";
import { rowKey, SettingsSideList } from "@/components/settings/settings-side-list";
import type { SettingsShell } from "@/components/settings/settings-host";
import { isSocialPlatform } from "@/lib/social/platforms";
import { platformLabels } from "@/lib/social/labels";
import { ConnectionsScreens } from "@/components/settings/screens/connections-screens";
import { ProfilePanel } from "@/components/settings/profile-panel";
import { ProfilePage } from "@/components/settings/screens/profile-page";
import { AutomaticStepsScreen } from "@/components/settings/screens/automatic-steps-screen";
import { MinistryBrandingScreen, MinistryDetailsPage, MinistryGeneralScreen, MinistryLocationsScreen, MinistryPublicScreen, MinistrySocialScreen, type MinistryShell } from "@/components/settings/screens/ministry-screens";
import { ComingSoonScreen, isComingSoon } from "@/components/settings/screens/coming-soon-screen";
import { HelpScreens } from "@/components/settings/screens/help-screens";
import { CalendarScreen } from "@/components/settings/screens/calendar-screen";
import { MinistriesScreens } from "@/components/settings/screens/ministries-screens";
import { MembersScreens } from "@/components/settings/screens/members-screens";
import { AccountPage } from "@/components/settings/screens/account-page";
import { EmailChangeScreen } from "@/components/settings/screens/email-change-screen";
import { LanguageRegionScreen } from "@/components/settings/screens/language-region-screen";
import { ArrowLeft } from "lucide-react";
import { AppearanceScreen } from "@/components/settings/screens/appearance-screen";
import { DomainsPanel } from "@/components/settings/domains-panel";
import { PlanPanel } from "@/components/plan/plan-panel";

type Props = {
  open: boolean; section: SettingsSectionId | null; /** The screen open inside the section (`?settings=account/email`), or null for the section itself. */ screen: string | null; /** The item open inside the screen (a location), or null. */ item: string | null; /** The phone list is asked for (`?settings=home` or an unknown value). */ home: boolean; sections: readonly SettingsSection[]; shell: SettingsShell; /** The section that was opened by itself: its Back closes the pop-up. */ alone?: string | null;
  onSection: (section: string) => void; onClose: () => void; onCloseAutoFocus: (event: Event) => void;
};

/**
 * The Settings pop-up: a section list beside the content from 768px. Below 768px it is full screen: the Settings list (SettingsHome), and each section
 * opened from it full screen with the round back button. Radix traps focus and closes on Escape; the desktop section list handles the arrow keys.
 */
export function SettingsDialog({ open, section, screen, item, home, sections, shell, alone = null, onSection, onClose, onCloseAutoFocus }: Props) {
  const t = useTranslations("SettingsDialog"), headingId = `${useId()}-heading`, phone = useMediaQuery(phoneSettingsQuery), wide = useMediaQuery("(min-width: 1024px)");
  const [query, setQuery] = useState(""), router = useRouter();
  // A closed pop-up forgets what was searched for.
  if (!open && query) setQuery("");
  const follow = (href: string) => guard(() => router.push(href));
  const list = phone && home, detail = phone && !home;
  // Full-screen headers say what the root row says.
  // The Coming soon screen is one screen for every such row: its title is the row's, and back returns to the list.
  // A screen that is one centred column: its title takes the cards' left edge, and the side list is the way back, not a link above the title.
  const column = section === "ministry" && screen === "church" && !item;
  // Closing a ministry is reached from the Danger zone, so that is where back leads.
  const closing = section === "data" && screen === "close";
  const soon = section === "help" && screen === "soon" && isComingSoon(item) ? item : null;
  // A screen opened from the root list goes back to the list; opened from inside its section it goes back there.
  const [rootKey, setRootKey] = useState<string | null>(null), fromRoot = screen !== null && item === null && rootKey === `${section}/${screen}`;
  // The view (Ministry or Personal) the list shows: a ministry's, while one is open; a section of the other view opens that view, so a deep link or a search result lands where it belongs.
  const [itemTitle, setItemTitle] = useState<string | null>(null), hasMinistry = sections.some((item) => item.group === "ministry"), [chosen, setChosen] = useState<SettingsContext>(hasMinistry ? "ministry" : "personal"), [searching, setSearching] = useState(false);
  const current = sections.find((item) => item.id === section);
  const { groups: ministryRows } = useRootRows({ sections, view: "ministry", shell, hints: false }), { groups: personalRows } = useRootRows({ sections, view: "personal", shell, hints: false });
  // The open page decides the view (a deep link or a search result lands in its own list); the phone's root list keeps the chosen tab. A "coming soon" page
  // belongs to the list its row is on.
  const soonInMinistry = soon !== null && ministryRows.some((group) => group.rows.some((row) => row.id === soon));
  const view: SettingsContext = !hasMinistry ? "personal" : list || !current ? chosen : current.group === "ministry" || soonInMinistry ? "ministry" : "personal";
  // Unsaved edits in a panel: closing the pop-up or opening another section first asks, so a stray Escape or click cannot drop them.
  // The flag lives in a ref as well as state: a panel reports it from an effect, so a key press right after typing (Escape) must still see the edit, not last render's value.
  const dirtyRef = useRef(false), [pending, setPending] = useState<(() => void) | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const setDirty = useCallback((next: boolean) => { dirtyRef.current = next; setUnsaved(next); }, []);
  const guard = useCallback((proceed: () => void) => { if (dirtyRef.current) setPending(() => proceed); else proceed(); }, [setPending]);
  // The pop-up's entries are the address (settings-host); only with unsaved edits does Back get a layer of its own, so it asks like the X does.
  useBackLayer({ open: open && unsaved, onOpenChange: (next) => { if (!next) guard(onClose); } });
  // On a wide screen choosing a view opens its first section, so the list and the content always belong together.
  const listed = (view === "ministry" ? ministryRows : personalRows).flatMap((group) => group.rows).map(rowKey);
  function showView(next: SettingsContext) {
    setChosen(next);
    const first = (next === "ministry" ? ministryRows : personalRows).flatMap((group) => group.rows).map(rowKey).find((key) => key !== null);
    if (first && next !== view) guard(() => onSection(first));
  }
  return <SettingsUnsaved.Provider value={setDirty}><ReferenceChrome.Provider value><Dialog open={open} backCloses={false} onOpenChange={(next) => { if (!next) guard(onClose); }}>
    <SignInAgainOnce><DialogContent dirty={false} data-settings-dialog data-form-plain="" data-settings-view={list ? "list" : detail ? "section" : undefined} showCloseButton={!phone} onCloseAutoFocus={onCloseAutoFocus}
      // Opens like a native screen: focus rests on the screen itself, not on its first row or tab (which would show a focus frame after a mouse click).
      onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
      className={cn("st-root outline-none top-0 left-0 h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] [&>[data-slot=dialog-close]]:top-[calc(0.25rem+env(safe-area-inset-top))] [&>[data-slot=dialog-close]]:right-[calc(0.25rem+env(safe-area-inset-right))] md:[&>[data-slot=dialog-close]]:top-2.5 md:[&>[data-slot=dialog-close]]:right-2.5 md:[&>[data-slot=dialog-close]]:rounded-full md:[&>[data-slot=dialog-close]]:bg-muted md:[&>[data-slot=dialog-close]]:opacity-100 md:[&>[data-slot=dialog-close]_svg]:size-5 sm:max-w-none md:p-0 md:top-[50%] md:left-[50%] md:h-[min(40rem,calc(100dvh-4rem))] md:w-full md:max-w-4xl md:translate-x-[-50%] md:translate-y-[-50%] md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)] md:rounded-2xl md:border flex", section === "plan" && "md:h-[min(48.75rem,calc(100dvh-4rem))] [&>[data-slot=dialog-close]]:z-20", detail && "pt-0")}>
      {phone ? <DialogHeader className="sr-only"><DialogTitle>{t("title")}</DialogTitle><DialogDescription>{t("description")}</DialogDescription></DialogHeader>
        : <><DialogHeader className="min-h-16 shrink-0 justify-center border-b px-16 text-center sm:text-center md:col-span-2" data-settings-titlebar=""><DialogTitle className="text-lg">{t("title")}</DialogTitle>
            <DialogDescription className="sr-only">{t("description")}</DialogDescription></DialogHeader>
        <div className="flex min-h-0 shrink-0 flex-col border-b bg-muted/40 md:border-b-0 md:border-e">
          <div className="flex items-center gap-1 px-2 pt-3 md:px-3">
            {hasMinistry && <SettingsViewTabs view={view} onView={showView} className="flex-1" />}
            {!wide && <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 md:size-9" aria-label={t("search.open")} onClick={() => setSearching(true)}><Search aria-hidden="true" className="size-4" /></Button>}
          </div>
          {wide && <div className="relative mx-3 mt-3"><Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" className="min-h-11 ps-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.placeholder")} autoComplete="off" data-settings-side-search="" /></div>}
          {wide && query.trim() ? <SettingsSideResults query={query} sections={sections} shell={shell} onSelect={(next) => guard(() => { setQuery(""); onSection(next); })} onFollow={follow} /> : <SettingsSideList sections={sections} view={view} shell={shell} current={closing ? "data/danger" : section && (soon ? `help/soon/${soon}` : screen ? `${section}/${screen}` : section)}
            onSelect={(next) => guard(() => onSection(next))} onFollow={follow} />}
        </div></>}
      {list && <SettingsHeader title={t("title")} onBack={() => guard(onClose)} backLabel={t("home.close")} closeIcon onSearch={() => setSearching(true)} searchLabel={t("search.open")} testId="settings-top-bar" />}
      {list && <div className="min-h-0 min-w-0 flex-1 overflow-y-auto"><SettingsHome sections={sections} shell={shell} view={view} onView={setChosen} onSection={(next) => { setRootKey(next); onSection(next); }} /></div>}
      {detail && section && <SettingsHeader title={soon ? t(`rootRows.${soon}`) : item && section === "help" ? t("yourReport") : item && itemTitle ? itemTitle : item && section === "connections" && isSocialPlatform(item) ? platformLabels[item] : item ? t(section === "members" ? "memberDetails" : section === "ministries" ? "membershipDetails" : "locationDetails") : screen ? t(`screens.${section}/${screen}`) : t(`sectionNames.${section}`)} backLabel={closing ? t("screens.data/danger") : soon ? t("home.back") : item && section !== "members" && section !== "ministries" ? t(`screens.${section}/${screen}`) : screen && !fromRoot ? t(`sectionNames.${section}`) : t("home.back")} onBack={() => guard(() => !closing && !soon && !item && !screen && section === alone ? onClose() : onSection(closing ? "data/danger" : soon ? settingsHome : item && section !== "members" && section !== "ministries" ? `${section}/${screen}` : (screen && !fromRoot) || item ? section : settingsHome))} onSearch={() => setSearching(true)} searchLabel={t("search.open")} testId="settings-back-bar" />}
      {!list && <section tabIndex={closing ? 0 : undefined} aria-labelledby={headingId} className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto p-4 md:p-6", detail && "pt-1")} data-settings-content>
        {section && <>
          {!phone && screen && !column && !listed.includes(soon ? `help/soon/${soon}` : `${section}/${screen}`) && <Button type="button" variant="ghost" className="-ms-2 mb-1 min-h-11 gap-1 px-2 text-muted-foreground" onClick={() => guard(() => onSection(closing ? "data/danger" : section))}><ArrowLeft aria-hidden="true" className="size-4" />{closing ? t("screens.data/danger") : t(`sectionNames.${section}`)}</Button>}
          <h2 id={headingId} className={cn("mb-5 text-xl font-semibold tracking-tight", column && "mx-auto w-full max-w-xl", section === "plan" && !detail && "md:sticky md:-top-6 md:z-10 md:-mx-6 md:-mt-6 md:mb-2 md:bg-[var(--st-bg)] md:px-6 md:pt-6 md:pb-3", detail && "sr-only")}>{soon ? t(`rootRows.${soon}`) : item && section === "help" ? t("yourReport") : screen ? t(`screens.${section}/${screen}`) : t(`sectionNames.${section}`)}</h2>
          {section === "profile" && !screen && <ProfilePage communities={shell.settings.communities?.length ?? null} onOpen={(key) => guard(() => onSection(key))} />}
          {section === "account" && !screen && <AccountPage accountId={shell.settings.accountId} onOpen={(key) => guard(() => onSection(key))} />}
          {section === "profile" && screen === "communities" && <ProfilePanel communities={shell.settings.communities ?? []} userId={shell.settings.userId} guard={guard} onDirtyChange={setDirty} />}
          {section === "account" && screen === "email" && <EmailChangeScreen />}
          {section === "account" && screen === "language" && <LanguageRegionScreen />}
          {section === "account" && screen === "purchases" && <PersonalLinksPanel kind="purchases" />}
          {section === "appearance" && <AppearanceScreen />}
          {section === "ministry" && shell.tenantId && <MinistryScreens item={item} ministry={{ tenantId: shell.tenantId, name: shell.ministryName ?? "", role: shell.role ?? "", audience: shell.audience ?? null, timeZone: shell.timeZone, linkInBio: shell.features.includes("linkInBio"), organizations: !shell.features.includes("organizationsOff"), pipelines: !shell.features.includes("pipelinesOff") }} screen={screen} onOpen={(key) => guard(() => onSection(key))} onLeave={onSection} />}
          {section === "plan" && shell.tenantId && <PlanPanel tenantId={shell.tenantId} />}
          {section === "members" && shell.tenantId && <MembersScreens ministry={{ tenantId: shell.tenantId, ministryName: shell.ministryName ?? "", role: shell.role ?? "", email: shell.email }} screen={screen} item={item} onOpen={(key) => guard(() => onSection(key))} />}
          {section === "connections" && shell.tenantId && <ConnectionsScreens shell={{ ...shell, tenantId: shell.tenantId }} screen={screen} item={item} onOpen={(key) => guard(() => onSection(key))} />}
          {section === "domains" && shell.tenantId && <DomainsPanel key={shell.tenantId} tenantId={shell.tenantId} />}
          {section === "notifications" && <NotificationsPanel shell={shell} />}
          {section === "calendar" && <CalendarScreen />}
          {section === "ministries" && <MinistriesScreens currentTenantId={shell.tenantId} item={item} onTitle={setItemTitle} onOpen={(key) => guard(() => onSection(key))} />}
          {section === "privacy" && (screen === "data" ? <PersonalDataScreen shell={shell} onOpen={(key) => guard(() => onSection(key))} /> : screen === "blocked" ? <BlockedScreen /> : <PrivacyPanel shell={shell} onOpen={(key) => guard(() => onSection(key))} />)}
          {section === "security" && (screen === "devices" ? <DevicesScreen /> : <SecurityPanel shell={shell} onOpen={(key) => guard(() => onSection(key))} />)}
          {section === "modules" && shell.tenantId && <ModulesPanel shell={shell} screen={screen} onOpen={(key) => guard(() => onSection(key))} />}
          {section === "data" && shell.tenantId && <DataPanel shell={shell} screen={screen} onOpen={(key) => guard(() => onSection(key))} />}
          {section === "saved" && <PersonalLinksPanel kind="saved" />}
          {soon && <ComingSoonScreen id={soon} owner={shell.role === "owner"} tenantId={shell.tenantId} email={shell.email} receiptsHref={pageHref(shell, "receiptSettings")} givingHref={pageHref(shell, "waysToGive")} onOpen={(key) => guard(() => onSection(key))} />}
          {section === "help" && !soon && <HelpScreens screen={screen} item={item} help={shell.settings.help} onTitle={setItemTitle} supportEmail={shell.settings.supportEmail} ministry={sections.some((s) => s.id === "ministry")} onOpen={(key) => guard(() => onSection(key))} />}
        </>}
      </section>}
      {/* For a screen with no line of its own by its fields. */}
      <SignInAgainLine fallback />
    </DialogContent></SignInAgainOnce>
    <SettingsSearch open={searching} onOpenChange={setSearching} sections={sections} role={shell.role} audience={shell.audience} features={shell.features} phoneShell={phone ? shell : null} onSelect={(next) => guard(() => onSection(next))} />
    <ConfirmDialog tone="neutral" open={pending !== null} onOpenChange={(next) => { if (!next) setPending(null); }} title={t("discardTitle")} description={t("discardBody")}
      cancelLabel={t("keepEditing")} confirmLabel={t("discard")} onConfirm={() => { const proceed = pending; setPending(null); setDirty(false); proceed?.(); }} />
  </Dialog></ReferenceChrome.Provider></SettingsUnsaved.Provider>;
}

function MinistryScreens({ ministry, screen, item, onOpen, onLeave }: { ministry: MinistryShell; screen: string | null; item: string | null; onOpen: (key: string) => void; onLeave: (key: string) => void }) {
  if (screen === "social") return <MinistrySocialScreen ministry={ministry} />;
  if (screen === "church") return <ChurchProfileScreen ministry={ministry} onOpen={onOpen} />;
  if (screen === "listing") return <MinistryListingScreen ministry={ministry} onOpen={onOpen} />;
  if (screen === "public") return <MinistryPublicScreen ministry={ministry} onOpen={onOpen} />;
  if (screen === "branding") return <MinistryBrandingScreen ministry={ministry} />;
  if (screen === "locations") return <MinistryLocationsScreen ministry={ministry} item={item} onOpen={onOpen} onLeave={onLeave} />;
  if (screen === "general") return <MinistryGeneralScreen ministry={ministry} />;
  if (screen === "automatic") return <AutomaticStepsScreen tenantId={ministry.tenantId} />;
  return <MinistryDetailsPage ministry={ministry} onOpen={onOpen} />;
}

function pageHref(shell: SettingsShell, id: "receiptSettings" | "waysToGive") {
  const entry = navEntries.find((item) => item.id === id);
  return entry && shell.tenantId && visibleTo(entry, shell.role, shell.audience, shell.features) ? `/workspaces/${shell.tenantId}${entry.path}` : undefined;
}
