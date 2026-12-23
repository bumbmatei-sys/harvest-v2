/** Harvest composition of the Settings switch row and the shared ConfirmDialog; no kit code of its own. */
"use client";
import { useState } from "react";
import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SettingsList } from "@/components/settings/settings-list";

/** The profile's publish switch, for every kind of ministry. Switching it off asks first. */
export function PublishProfileRow({ published, label, detail, onChange }: { published: boolean; label: string; detail: string; onChange: (on: boolean) => void }) {
  const t = useTranslations("SettingsScreens.ministry"), [confirm, setConfirm] = useState(false);
  return <>
    <SettingsList groups={[{ id: "publish", rows: [{ id: "publish", kind: "switch", plain: true, icon: MapPin, label, detail, checked: published,
      onCheckedChange: (on) => { if (on) onChange(true); else setConfirm(true); } }] }]} />
    <ConfirmDialog tone="destructive" open={confirm} onOpenChange={setConfirm} title={t("unpublishTitle")} description={t("unpublishBody")} cancelLabel={t("keepPublished")} confirmLabel={t("unpublish")}
      onConfirm={() => { setConfirm(false); onChange(false); }} />
  </>;
}
