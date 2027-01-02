import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { rootNamespaces } from "@/i18n/client-namespaces.generated";
import { pickMessages } from "@/i18n/pick-messages";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import { earlyTapBootstrap } from "@/lib/early-tap";
import { historyGuardBootstrap } from "@/lib/history-guard";
import { ExtraMenuRowProvider } from "@/components/extra-menu-row";
import { staffEntry } from "@/server/platform/staff-entry";
import { imeEnterBootstrap } from "@/lib/ime-enter";
import { titleFallbackBootstrap } from "@/lib/title-fallback";
import { themeBootstrap } from "@/lib/theme";
import { headers } from "next/headers";
import { ReaderZoneProvider } from "@/components/reader-zone";
import { hasSignInCookie, narrowScreen, readerZone } from "@/server/reader-zone";
import { chosenZone } from "@/server/page-zone";
import { NarrowProvider } from "@/components/phone-nav/narrow";
import { requestSession } from "@/server/request-session";
import { getWorkspace } from "@/server/workspaces";
import { getDb } from "@/db/client";
import { AccessError } from "@/server/permissions";
import type { BrandTheme } from "@/lib/theme";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { FreshPages } from "@/components/fresh-pages";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { OfflineAccessCheck } from "@/components/offline-access-check";
import { WebVitalsLoader } from "@/components/web-vitals-loader";
import { appVersion, webVitalsEnabled } from "@/server/web-vitals";
import { NewVersion } from "@/components/new-version";
import { Toaster } from "@/components/ui/sonner";
import { SignOutConfirmHost } from "@/components/sign-out-confirm";
import { SignInAgainHost } from "@/components/sign-in-again";
import { DevicePerson } from "@/components/device-person";
import { ThemeRestore } from "@/components/theme-restore";
import { ThemeColor } from "@/components/theme-color";
import { metadataBase, publicAppBase } from "@/lib/site-address";
import "./globals.css";
// Written by scripts/generate-offline.ts from src/lib/theme-registry.ts before every build; it must follow globals.css.
import "../../generated/theme.css";
import { LegalProvider } from "@/components/legal/legal-provider";
import { InvitationOnlyProvider } from "@/components/sign-in/invitation-only";
import { signupByInvitation } from "@/server/signup-switch";
import { legalPagesEnabled } from "@/lib/legal-mode";
import { MotionProvider } from "@/components/motion-provider";
/** Edge to edge (founder, 26 Nov): pages draw under the notch and home bar; each shell, bar and sheet keeps its content clear with env(safe-area-inset-*). */
export const viewport: Viewport = { viewportFit: "cover", colorScheme: "light dark" };
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  // The icons come from the app address, so a page shown on the website address asks the website for nothing of the app's.
  const from = publicAppBase();
  return { metadataBase: metadataBase(), title: t("title"), description: t("description"), icons: { icon: `${from}/icons/icon-192.png`, apple: `${from}/icons/apple-touch-icon-180.png` } };
}
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  const titleFallback = (await getTranslations("Metadata"))("title");
  // Only what the shell's client components read; each section adds its own (src/i18n/scoped-messages.tsx). Server components keep the whole catalogue.
  const messages = pickMessages(await getMessages(), rootNamespaces);
  let brandTheme: BrandTheme = "original";
  const requestHeaders = await headers();
  const workspace = requestHeaders.get("x-harvest-workspace");
  if (workspace) {
    try {
      const session = await requestSession();
      if (session) brandTheme = (await getWorkspace(getDb(), session.user.id, workspace)).brandTheme;
    } catch (error) {
      if (!(error instanceof AccessError)) console.error("workspace_theme_load_failed");
    }
  }
  // On the website address the app registers no service worker and reports no speed data: it would take over the website (proxy.ts).
  const onWebsite = requestHeaders.get("x-harvest-website") === "1";
  // Whose page this is: what is written on it is only ever saved in that name.
  const signedIn = !onWebsite && await hasSignInCookie() ? (await requestSession().catch(() => null))?.user ?? null : null;
  // The staff row of the account menus: sent only to someone with a staff role.
  const staffRow = signedIn ? await staffEntry(signedIn.id) : null;
  const page = staffRow ? <ExtraMenuRowProvider row={staffRow}>{children}</ExtraMenuRowProvider> : children;
  return <html lang={locale} data-phone-curve={unifiedNavEnabled() ? "" : undefined} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: imeEnterBootstrap }} /><script dangerouslySetInnerHTML={{ __html: historyGuardBootstrap }} /><script dangerouslySetInnerHTML={{ __html: earlyTapBootstrap }} /><script dangerouslySetInnerHTML={{ __html: titleFallbackBootstrap(titleFallback) }} /><script dangerouslySetInnerHTML={{ __html: themeBootstrap(brandTheme) }} /></head><body><NextIntlClientProvider messages={messages}>{!onWebsite && <NewVersion />}<ThemeRestore brand={brandTheme} /><ThemeColor />{!onWebsite && <RegisterServiceWorker />}{signedIn && <FreshPages />}{!onWebsite && <OfflineAccessCheck />}{!onWebsite && webVitalsEnabled() && <WebVitalsLoader version={appVersion()} />}<LegalProvider enabled={legalPagesEnabled()}><InvitationOnlyProvider enabled={signupByInvitation()}><DevicePerson id={signedIn?.id ?? null} /><MotionProvider><ReaderZoneProvider initial={await readerZone()} chosen={await chosenZone()} remember={await hasSignInCookie()}><NarrowProvider initial={await narrowScreen()} remember={await hasSignInCookie()}>{page}</NarrowProvider></ReaderZoneProvider></MotionProvider></InvitationOnlyProvider></LegalProvider><Toaster /><SignOutConfirmHost /><SignInAgainHost person={signedIn ? { id: signedIn.id, email: signedIn.email } : null} /></NextIntlClientProvider></body></html>;
}
