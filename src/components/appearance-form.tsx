"use client";
import { errorMessage } from "@/i18n/messages";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { useRouter } from "next/navigation";
import { applyTheme, BRAND_THEMES, themeRegistry, type BrandTheme } from "@/lib/theme";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
/** The ministry default theme (owners and admins), used by everyone who has not chosen their own on this browser. */
export function AppearanceForm({ tenantId, current, writable }: { tenantId: string; current: BrandTheme; writable: boolean }) {
  const t = useTranslations("ComponentsAppearanceForm"), names = useTranslations("ThemeNames");
  const router = useRouter(), hydrated = useHydrated();
  const [theme, setTheme] = useState(current), [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  async function save(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/workspaces/${tenantId}/appearance`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brandTheme: theme }) });
      if (response.status === 401) { router.replace("/sign-in"); return; }
      if (!response.ok) { setError(errorMessage((await response.json()).error) ?? t("couldNotSaveAppearanceTryAgain")); return; }
      applyTheme(theme); setMessage(t("workspaceAppearanceSaved")); router.refresh();
    } catch { setError(t("couldNotConnectPleaseTryAgain")); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-4">
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="flex flex-wrap items-center gap-2">
      <Select value={theme} onValueChange={(value) => setTheme(value as BrandTheme)} disabled={!hydrated || !writable || busy}>
        <SelectTrigger aria-label={t("defaultBrandTheme")} className="min-h-11 w-full bg-card sm:w-64 lg:min-h-9"><SelectValue /></SelectTrigger>
        <SelectContent>{BRAND_THEMES.map((brand) => <SelectItem key={brand} value={brand}>{names(themeRegistry[brand].labelKey)}</SelectItem>)}</SelectContent>
      </Select>
      {writable && <Button className="min-h-11 lg:min-h-8" size="sm" disabled={busy || theme === current}>{busy ? t("saving") : t("saveAppearance")}</Button>}
    </div>
    {message && <Alert role="status"><AlertDescription>{message}</AlertDescription></Alert>}
    {!writable && <Alert><AlertDescription>{t("onlyOwnersAndAdminsCanChangeTheWorkspace")}</AlertDescription></Alert>}
  </form>;
}
