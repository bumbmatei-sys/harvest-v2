/** Harvest-owned composition, no kit code of its own: the shared Button and StatusBadge. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { SettingsLink } from "@/components/settings/settings-link";
import { useCrmRequest } from "@/components/crm/request";
import { cn } from "@/lib/utils";
import { keptLines } from "@/lib/service-times";
import { stepParam } from "@/lib/step-param";

type Contact = { value: string; showOnPublicPage: boolean };
type Read = { details: { denomination?: string; description?: string; website?: string; serviceTimes?: string[]; email?: Contact; phone?: Contact;
  locations?: { id: string; name: string; address1: string; city: string; services?: { day: number }[] }[] }; hidden?: string[]; canEditContacts?: boolean };

/**
 * The page editor's facts, read only (founder, 22 Dec 2026): Settings holds the one form for them, and Edit opens it over this step. What is marked
 * Hidden is not on the public page.
 */
export function MinistryDetailsStep({ tenantId, canEdit, stepped = false }: { tenantId: string; canEdit: boolean; /** Shown as a step of the wide editor, which the address names. */ stepped?: boolean }) {
  const t = useTranslations("LinkInBio.details"), request = useCrmRequest();
  const pathname = usePathname(), params = useSearchParams(), editing = params.has("settings");
  const [read, setRead] = useState<Read | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  // Read again when the settings form closes, so what was just saved shows here.
  useEffect(() => {
    if (editing) return;
    let live = true;
    void request<Read>(`/api/workspaces/${tenantId}/profile?details=1`, { method: "GET" }).then((result) => {
      if (!live) return;
      setFailed(!result.ok);
      if (result.ok) setRead(result.data);
    });
    return () => { live = false; };
  }, [request, tenantId, editing, attempt]);

  if (failed) return <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("failed")}
    <Button type="button" variant="outline" className="min-h-11" onClick={() => setAttempt((value) => value + 1)}>{t("retry")}</Button></AlertDescription></Alert>;
  if (!read) return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner decorative size="sm" />{t("loading")}</p>;
  const { details, hidden = [], canEditContacts: owner = false } = read;
  const planned = (details.locations ?? []).flatMap((place) => place.services ?? []);
  const typed = keptLines(details.serviceTimes ?? [], planned);
  const rows: { id: string; label: string; value: string; hidden: boolean }[] = [
    { id: "denomination", label: t("denomination"), value: details.denomination ?? "", hidden: hidden.includes("tradition") },
    { id: "description", label: t("description"), value: details.description ?? "", hidden: hidden.includes("description") },
    { id: "website", label: t("website"), value: details.website ?? "", hidden: hidden.includes("website") },
    // What the page shows: the planned services, then the typed lines for other days.
    { id: "serviceTimes", label: t("serviceTimes"), value: [...(planned.length ? [t("fromServices")] : []), ...typed].join(", "), hidden: typed.length > 0 && hidden.includes("serviceTimes") },
    { id: "locations", label: t("locations"), value: (details.locations ?? []).map((place) => [place.name, place.address1, place.city].filter(Boolean).join(", ")).join("; "),
      hidden: (details.locations ?? []).some((place) => hidden.includes(`location:${place.id}`)) },
    { id: "email", label: t("email"), value: details.email?.value ?? "", hidden: Boolean(details.email) && !details.email!.showOnPublicPage },
    { id: "phone", label: t("phone"), value: details.phone?.value ?? "", hidden: Boolean(details.phone) && !details.phone!.showOnPublicPage },
  ];
  // Only an owner is sent email, phone and hidden facts. Anyone else sees what is filled in and public, and is never told something is "Not added".
  const shown = owner ? rows : rows.filter((row) => row.id !== "email" && row.id !== "phone" && row.value !== "");
  // The wide editor's step is named here: the router's copy of the address can lag behind its `?step=`, and a link without it counts as leaving the
  // editor. The phone builder has no steps, so it adds none: an added one would be a history entry of its own, under Settings.
  const next = new URLSearchParams(params.toString()); if (stepped) next.set(stepParam, "details"); next.set("settings", "ministry");
  return <div data-ministry-details="">
    {/* Top right of the card from 1024px, first in the step on phones: in view without scrolling. */}
    {canEdit && <div className="flex justify-end lg:absolute lg:end-6 lg:top-4"><Button asChild variant="outline" className="min-h-11"><SettingsLink section="ministry" over href={`${pathname}?${next}`} scroll={false}><Pencil aria-hidden="true" />{t("edit")}</SettingsLink></Button></div>}
    <dl className="divide-y">{shown.map((row) => <div key={row.id} className="grid gap-x-4 gap-y-0.5 py-2.5 lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-baseline" data-detail={row.id}>
      <dt className="text-xs text-muted-foreground lg:text-sm">{row.label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
        <span className={cn("min-w-0 break-words", !row.value && "text-muted-foreground")}>{row.value || t("notAdded")}</span>
        {row.value && row.hidden && <StatusBadge tone="neutral" label={t("hidden")} />}
      </dd>
    </div>)}</dl>
  </div>;
}
