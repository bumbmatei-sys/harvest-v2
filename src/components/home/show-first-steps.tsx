/* Built from the shared Settings list (no kit code). */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ListChecks } from "lucide-react";
import { SettingsList } from "@/components/settings/settings-list";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

/** Brings a hidden "First steps" card back to its Home; nothing shows when it was not hidden. */
export function ShowFirstSteps({ url }: { url: string }) {
  const t = useTranslations("FirstSteps"), request = useRequest(), [hidden, setHidden] = useState(false);
  useEffect(() => {
    let live = true;
    void request<{ hidden: boolean }>(url, { method: "GET" }).then((result) => { if (live && result.ok) setHidden(result.data.hidden); });
    return () => { live = false; };
  }, [url, request]);
  if (!hidden) return null;
  async function show() {
    setHidden(false);
    const result = await request(url, { method: "PUT", body: { hidden: false } });
    if (!result.ok) { setHidden(true); notify.error(result.error); }
  }
  return <SettingsList groups={[{ id: "first-steps", rows: [{ id: "first-steps", kind: "open", icon: ListChecks, label: t("show"), onSelect: () => void show() }] }]} />;
}
