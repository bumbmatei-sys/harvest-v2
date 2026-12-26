"use client";
import { heldFetch } from "@/lib/session-held";
import { SignInAgainLine } from "@/components/sign-in-again";
import { requestError } from "@/i18n/errors";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/hooks/use-hydrated";
import type { Audience } from "@/lib/audience";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MinistryTypeCards } from "@/components/ministry-type-cards";
import { SettingsSection } from "@/components/settings/settings-section";
import { TimeZoneCombobox } from "@/components/time-zone-combobox";
import { StickySaveBar } from "@/components/sticky-save-bar";
import { notify } from "@/lib/toast";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import { SavedStatus } from "@/components/settings/saved-status";

/** `inline` (the Settings pop-up) ends the form with its own Save button: the sticky bar belongs to full pages. */
export function MinistrySettingsForm({ tenantId, current, timeZone: currentZone = "UTC", writable, inline = false }: { tenantId: string; current: Audience | null; timeZone?: string; writable: boolean; inline?: boolean }) {
  const t = useTranslations("ComponentsMinistrySettingsForm");
  const router = useRouter(), hydrated = useHydrated();
  const [audience, setAudience] = useState(current), [saved, setSaved] = useState(current), [zone, setZone] = useState(currentZone), [savedZone, setSavedZone] = useState(currentZone), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const dirty = writable && (audience !== saved || zone !== savedZone), formId = inline ? "ministry-settings-form-inline" : "ministry-settings-form";
  async function commit(audience: Audience | null, zone: string, quiet = false): Promise<boolean> {
    // The ministry type is optional (17 Dec 2026): a ministry without one can still save its other settings.
    if (audience === saved && zone === savedZone) return true;
    setBusy(true); setError("");
    try {
      const send = (path: string, body: object) => heldFetch(`/api/workspaces/${tenantId}/${path}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true });
      if (audience && audience !== saved) {
        const { response, leave } = await send("audience", { audience });
        if (leave) { router.replace("/sign-in"); return false; }
        if (!response.ok) { setError(requestError((await response.json()).error) ?? t("couldNotSaveTryAgain")); return false; }
        setSaved(audience);
      }
      if (zone !== savedZone) {
        const { response, leave } = await send("time-zone", { timeZone: zone });
        if (leave) { router.replace("/sign-in"); return false; }
        if (!response.ok) { setError(requestError((await response.json()).error) ?? t("couldNotSaveTryAgain")); return false; }
        setSavedZone(zone);
      }
      if (!quiet) notify.success(t("saved")); router.refresh(); return true;
    } catch { setError(t("couldNotConnectPleaseTryAgain")); return false; }
    finally { setBusy(false); }
  }
  async function save(event: React.SubmitEvent<HTMLFormElement>) { event.preventDefault(); await commit(audience, zone); }
  // In the Settings pop-up the form saves by itself (no Save button): each change is sent a moment later, and the status line says so.
  const auto = useSettingsAutosave<{ audience: Audience | null; zone: string }>(async (next) => (await commit(next.audience, next.zone, true)));
  function changed(next: { audience?: Audience | null; zone?: string }) {
    const merged = { audience: next.audience === undefined ? audience : next.audience, zone: next.zone ?? zone };
    if (next.audience !== undefined) setAudience(next.audience);
    if (next.zone !== undefined) setZone(next.zone);
    if (inline) { auto.schedule(merged); auto.flush(); }
  }
  const suffix = inline ? "-inline" : "", level = inline ? 3 : 2;
  return <form id={formId} onSubmit={save} className="space-y-4" data-testid="ministry-settings">
    <SignInAgainLine>{error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}</SignInAgainLine>
    {!writable && <Alert><AlertDescription>{t("onlyOwnersAndAdmins")}</AlertDescription></Alert>}
    <SettingsSection id={`ministry-type${suffix}`} title={t("typeTitle")} description={t("typeDescription")} stacked={inline} level={level}>
      <MinistryTypeCards id={`ministry-audience${suffix}`} labelledBy={`ministry-type${suffix}-title`} value={audience} onChange={(value) => changed({ audience: value })} disabled={!hydrated || !writable || busy} />
    </SettingsSection>
    <SettingsSection id={`ministry-zone${suffix}`} title={t("timeZone")} description={t("zoneDescription")} stacked={inline} level={level}>
      <TimeZoneCombobox id={`ministry-time-zone${suffix}`} labelledBy={`ministry-zone${suffix}-title`} value={zone} onChange={(value) => changed({ zone: value })} disabled={!hydrated || !writable || busy} />
    </SettingsSection>
    {writable && inline ? <SavedStatus state={auto.state} />
      : writable ? <StickySaveBar form={formId} dirty={dirty} busy={busy} onDiscard={() => { setAudience(saved); setZone(savedZone); setError(""); }} /> : null}
  </form>;
}
