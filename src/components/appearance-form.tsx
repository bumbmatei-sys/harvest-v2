"use client";
import { errorMessage } from "@/i18n/messages";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { useRouter } from "next/navigation";
import { applyTheme, BRAND_THEMES, themeRegistry, type BrandTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
export function AppearanceForm({ tenantId, current, writable }: { tenantId: string; current: BrandTheme; writable: boolean }) {
  const t = useTranslations("ComponentsAppearanceForm");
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
    <div className="space-y-1"><p id="workspace-brand-label" className="text-sm font-medium">{t("defaultBrandTheme")}</p><p id="workspace-brand-help" className="text-xs text-muted-foreground">{t("usedWhenAPersonHasNoAppearanceOverride")}</p></div>
    <RadioGroup orientation="horizontal" value={theme} onValueChange={(value) => setTheme(value as BrandTheme)} disabled={!hydrated || !writable || busy} aria-labelledby="workspace-brand-label" aria-describedby="workspace-brand-help" className="grid gap-3 sm:grid-cols-2">
      {BRAND_THEMES.map((brand) => <Label key={brand} htmlFor={`brand-${brand}`} className={cn("flex cursor-pointer flex-col items-stretch gap-3 rounded-xl border bg-card p-3 font-normal has-disabled:cursor-default", theme === brand && "border-ring ring-1 ring-ring")}>
        <ThemePreview brand={brand} />
        <span className="flex min-h-11 items-center gap-2 lg:min-h-0"><RadioGroupItem id={`brand-${brand}`} value={brand} /><span className="flex-1 text-sm font-medium">{t(themeRegistry[brand].labelKey)}</span></span>
      </Label>)}
    </RadioGroup>
    {message && <Alert role="status"><AlertDescription>{message}</AlertDescription></Alert>}
    {writable ? <div className="space-y-4"><Separator /><div className="flex justify-end"><Button size="sm" disabled={busy || theme === current}>{busy ? t("saving") : t("saveAppearance")}</Button></div></div> : <Alert><AlertDescription>{t("onlyOwnersAndAdminsCanChangeTheWorkspace")}</AlertDescription></Alert>}
  </form>;
}

/** A small, non-interactive picture of the app drawn in one palette (the tokens come from `.theme-preview[data-preview-brand]` in theme-registry). */
function ThemePreview({ brand }: { brand: BrandTheme }) {
  return <div aria-hidden="true" data-preview-brand={brand} className="theme-preview flex h-28 overflow-hidden rounded-lg border bg-shell-canvas text-foreground">
    <div className="flex w-1/4 flex-col gap-1.5 border-r bg-sidebar p-2">
      <span className="h-2 w-3/4 rounded-full bg-sidebar-foreground/40" /><span className="h-2 w-full rounded-full bg-sidebar-accent" /><span className="h-2 w-2/3 rounded-full bg-sidebar-foreground/25" /><span className="h-2 w-3/4 rounded-full bg-sidebar-foreground/25" />
    </div>
    <div className="flex flex-1 flex-col gap-2 bg-background p-2.5">
      <span className="h-2.5 w-1/2 rounded-full bg-foreground/80" />
      <div className="flex flex-1 flex-col justify-between rounded-md border bg-card p-2 shadow-xs">
        <span className="h-1.5 w-3/4 rounded-full bg-muted-foreground/40" />
        <span className="flex items-center gap-1.5"><span className="h-4 w-12 rounded-sm bg-action" /><span className="h-4 w-9 rounded-sm border bg-background" /><span className="ml-auto h-3 w-8 rounded-full bg-(--accent-primary-soft)" /></span>
      </div>
    </div>
  </div>;
}
