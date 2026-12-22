/** Harvest-owned composition, no kit code of its own: shadcn Item and Button, the shared StatusBadge and FormSection. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { useCrmRequest } from "@/components/crm/request";

type Contact = { value: string; showOnPublicPage: boolean };
type Read = { details: { denomination?: string; description?: string; website?: string; serviceTimes?: string[]; email?: Contact; phone?: Contact;
  locations?: { id: string; name: string; address1: string; city: string }[] }; hidden?: string[] };

/**
 * The page editor's facts, read only (founder, 22 Dec 2026): Settings holds the one form for them, and Edit opens it over this step. What is marked
 * Hidden is not on the public page.
 */
export function MinistryDetailsStep({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const t = useTranslations("LinkInBio.details"), request = useCrmRequest();
  const pathname = usePathname(), params = useSearchParams(), editing = params.has("settings"), router = useRouter(), edited = useRef(false);
  const [read, setRead] = useState<Read | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  // Read again when the settings form closes, so what was just saved shows here.
  useEffect(() => {
    if (editing) { edited.current = true; return; }
    // The preview's About and Service times come from the server, so read the page again after an edit.
    if (edited.current) { edited.current = false; router.refresh(); }
    let live = true;
    void request<Read>(`/api/workspaces/${tenantId}/profile?details=1`, { method: "GET" }).then((result) => {
      if (!live) return;
      setFailed(!result.ok);
      if (result.ok) setRead(result.data);
    });
    return () => { live = false; };
  }, [request, tenantId, editing, attempt, router]);

  if (failed) return <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("failed")}
    <Button type="button" variant="outline" className="min-h-11" onClick={() => setAttempt((value) => value + 1)}>{t("retry")}</Button></AlertDescription></Alert>;
  if (!read) return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner decorative size="sm" />{t("loading")}</p>;
  const { details, hidden = [] } = read;
  const rows: { id: string; label: string; value: string; hidden: boolean }[] = [
    { id: "denomination", label: t("denomination"), value: details.denomination ?? "", hidden: hidden.includes("tradition") },
    { id: "description", label: t("description"), value: details.description ?? "", hidden: hidden.includes("description") },
    { id: "website", label: t("website"), value: details.website ?? "", hidden: hidden.includes("website") },
    { id: "serviceTimes", label: t("serviceTimes"), value: (details.serviceTimes ?? []).join(", "), hidden: hidden.includes("serviceTimes") },
    { id: "locations", label: t("locations"), value: (details.locations ?? []).map((place) => [place.name, place.address1, place.city].filter(Boolean).join(", ")).join("; "),
      hidden: (details.locations ?? []).some((place) => hidden.includes(`location:${place.id}`)) },
    { id: "email", label: t("email"), value: details.email?.value ?? "", hidden: Boolean(details.email) && !details.email!.showOnPublicPage },
    { id: "phone", label: t("phone"), value: details.phone?.value ?? "", hidden: Boolean(details.phone) && !details.phone!.showOnPublicPage },
  ];
  const next = new URLSearchParams(params.toString()); next.set("settings", "ministry");
  return <div className="space-y-4" data-ministry-details="">
    <ul className="divide-y">{rows.map((row) => <li key={row.id}><Item className="rounded-none border-0 px-0 py-3" data-detail={row.id}>
      <ItemContent className="min-w-0 gap-0.5">
        <ItemTitle className="text-xs font-normal text-muted-foreground">{row.label}</ItemTitle>
        <ItemDescription className="line-clamp-none break-words text-sm text-foreground">{row.value || t("notAdded")}</ItemDescription>
      </ItemContent>
      {row.value && row.hidden && <ItemActions><StatusBadge tone="neutral" label={t("hidden")} /></ItemActions>}
    </Item></li>)}</ul>
    {canEdit && <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`${pathname}?${next}`} scroll={false}><Pencil aria-hidden="true" />{t("edit")}</Link></Button>}
  </div>;
}
