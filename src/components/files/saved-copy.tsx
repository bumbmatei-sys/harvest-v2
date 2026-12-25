/** Harvest-owned composition, no kit code: the shared Button, PhoneRoundButton and Spinner around "Save offline" (drawings offline-reader). */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Download, Trash2 } from "lucide-react";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useOfflineSupported } from "@/components/library/resource-parts";
import { announce } from "@/lib/announce";
import { authClient } from "@/lib/auth-client";
import { keepFile, refKey, type FileRef } from "@/lib/member-files";
import { listOfflineFiles, offlineChanged, offlineOwnerKey, offlineSupported, readOfflineFile, removeOfflineFile, type OfflineFile } from "@/lib/offline-files";
import { notify } from "@/lib/toast";

/** Who is signed in. Without internet the session cannot be asked, so it is whoever this device's copies belong to. */
export async function currentUser() {
  const session = await authClient.getSession().catch(() => null);
  if (session && !session.error) return session.data?.user.id ?? null;
  try { return window.localStorage.getItem(offlineOwnerKey); } catch { return null; }
}

/** The bytes of this person's copy on this device, when there is one. */
export async function deviceCopy(file: FileRef) {
  const user = offlineSupported() ? await currentUser() : null;
  return user ? readOfflineFile(user, refKey(file)).catch(() => null) : null;
}

/** This device's copy of one file, for whoever is signed in. `supported` is false until known and where the browser keeps none. */
export function useSavedCopy(file: FileRef | null) {
  const t = useTranslations("Library"), supported = useOfflineSupported() === true;
  const [user, setUser] = useState<string | null>(null), [copy, setCopy] = useState<OfflineFile | null>(null), [busy, setBusy] = useState(false);
  const key = file ? refKey(file) : null;
  useEffect(() => {
    if (!key || !supported) return;
    let live = true;
    const read = async () => {
      const id = await currentUser();
      const found = id ? (await listOfflineFiles(id)).find((item) => item.key === key) ?? null : null;
      if (live) { setUser(id); setCopy(found); }
    };
    void read().catch(() => {});
    window.addEventListener(offlineChanged, read);
    return () => { live = false; window.removeEventListener(offlineChanged, read); };
  }, [key, supported]);
  async function save() {
    if (!file || !user) return;
    setBusy(true);
    const saved = await keepFile(user, file).catch(() => null);
    setBusy(false);
    // The button itself shows it, so the words are for screen readers: a notice would cover the reader's own controls.
    if (saved) { setCopy(saved); announce(t("savedNote")); } else notify.error(t("saveFailed"));
  }
  async function remove() {
    if (!user || !key) return;
    await removeOfflineFile(user, key).catch(() => {});
    setCopy(null);
  }
  return { supported: supported && Boolean(file), ready: Boolean(user), copy, busy, save, remove };
}
export type SavedCopy = ReturnType<typeof useSavedCopy>;

/** "Save offline", or "Remove from device" once saved: the round header button, a row's icon, or the full-width button of the file's own screen. */
export function SaveOffline({ state, name, variant }: { state: SavedCopy; name: string; variant: "round" | "row" | "full" }) {
  const t = useTranslations("Library");
  if (!state.supported) return null;
  const saved = Boolean(state.copy), act = () => void (saved ? state.remove() : state.save()), disabled = state.busy || !state.ready;
  const Icon = saved ? (variant === "full" ? Trash2 : Check) : Download;
  const icon = state.busy ? <Spinner decorative size="sm" /> : <Icon aria-hidden="true" className="size-[18px]" />;
  const label = saved ? t("removeOffline") : t("saveOffline");
  if (variant === "round") return <PhoneRoundButton label={label} onClick={act} disabled={disabled} data-save-offline={saved ? "saved" : "no"}>{icon}</PhoneRoundButton>;
  if (variant === "row") return <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-full" aria-label={saved ? t("removeNamed", { name }) : t("saveNamed", { name })}
    onClick={act} disabled={disabled} data-save-offline={saved ? "saved" : "no"}>{icon}</Button>;
  return <Button type="button" variant="outline" className="min-h-13 w-full rounded-full text-base shadow-soft" onClick={act} disabled={disabled} aria-busy={state.busy || undefined} data-save-offline={saved ? "saved" : "no"}>
    {icon}{state.busy ? t("saving") : label}</Button>;
}
