/** Harvest-owned: the do-not-contact switch on a person, for owners and admins (the server refuses everyone else). Shared card and switch. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

export function DoNotContact({ tenantId, contactId, restricted }: { tenantId: string; contactId: string; restricted: boolean }) {
  const t = useTranslations("Privacy.doNotContact"), request = useRequest(), router = useRouter();
  const [on, setOn] = useState(restricted), [busy, setBusy] = useState(false);
  async function change(next: boolean) {
    setOn(next); setBusy(true);
    const result = await request(`/api/workspaces/${tenantId}/contacts/${contactId}/restriction`, { method: "PUT", body: { restricted: next } });
    setBusy(false);
    if (!result.ok) { setOn(!next); notify.error(result.error); return; }
    router.refresh();
  }
  return <Card className="px-4 py-3" data-do-not-contact="">
    <Label className="flex min-h-11 items-center justify-between gap-3">
      <span className="min-w-0"><span className="block text-sm font-semibold">{t("title")}</span><span className="block text-xs font-normal text-muted-foreground">{t("hint")}</span></span>
      <Switch checked={on} disabled={busy} onCheckedChange={(next) => void change(next)} aria-label={t("title")} />
    </Label>
  </Card>;
}
