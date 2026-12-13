import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import { historyGuardBootstrap } from "@/lib/history-guard";
import { themeBootstrap } from "@/lib/theme";
import { headers } from "next/headers";
import { getAuth } from "@/server/auth-instance";
import { getWorkspace } from "@/server/workspaces";
import { getDb } from "@/db/client";
import { AccessError } from "@/server/permissions";
import type { BrandTheme } from "@/lib/theme";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { WebVitalsReporter } from "@/components/web-vitals-reporter";
import { appVersion, webVitalsEnabled } from "@/server/web-vitals";
import { Toaster } from "@/components/ui/sonner";
import { SignOutConfirmHost } from "@/components/sign-out-confirm";
import { themeStyles } from "@/lib/theme-registry";
import { metadataBase } from "@/lib/site-address";
import "./globals.css";
/** Edge to edge (founder, 26 Nov): pages draw under the notch and home bar; each shell, bar and sheet keeps its content clear with env(safe-area-inset-*). */
export const viewport: Viewport = { viewportFit: "cover", colorScheme: "light dark" };
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { metadataBase: metadataBase(), title: t("title"), description: t("description"), icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" } };
}
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  let brandTheme: BrandTheme = "original";
  const requestHeaders = await headers();
  const workspace = requestHeaders.get("x-harvest-workspace");
  if (workspace) {
    try {
      const session = await getAuth().api.getSession({ headers: requestHeaders });
      if (session) brandTheme = (await getWorkspace(getDb(), session.user.id, workspace)).brandTheme;
    } catch (error) {
      if (!(error instanceof AccessError)) console.error("workspace_theme_load_failed");
    }
  }
  return <html lang={locale} className={GeistSans.variable} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: historyGuardBootstrap }} /><style dangerouslySetInnerHTML={{ __html: themeStyles }} /><script dangerouslySetInnerHTML={{ __html: themeBootstrap(brandTheme) }} /></head><body><NextIntlClientProvider><RegisterServiceWorker />{webVitalsEnabled() && <WebVitalsReporter version={appVersion()} />}{children}<Toaster /><SignOutConfirmHost /></NextIntlClientProvider></body></html>;
}
