"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ellipsis, Merge } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { PhoneHeaderActions } from "@/components/phone-nav/header-actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { RecordPicker } from "./record-picker";
import { useCrmRequest } from "./request";

type Preview = {
  kept: { id: string; name: string; version: number }; merged: { id: string; name: string; version: number };
  identifiers: { moved: { kind: string; value: string }[]; dropped: { kind: string; value: string }[] };
  links: number; consents: number; tasks: number; notes: number; deals: number; values: number; activities: number; notesText: "copied" | "dropped" | "none";
};

/**
 * Explicit merge (owners and admins): pick the duplicate, read exactly what moves to this person,
 * then confirm. Nothing merges from a suggestion alone, and the merged person is erased.
 */
export function MergeDialog({ tenantId, contactId, contactName, preset = null, compact = false, headerMenu = false }: {
  tenantId: string; contactId: string; contactName: string; preset?: { id: string; name: string } | null; compact?: boolean; /** The record's own action: a button on wide screens, the header's ••• below that. */ headerMenu?: boolean;
}) {
  const t = useTranslations("Merge"), shell = useTranslations("ComponentsAppShell");
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const [open, setOpen] = useState(false), [preview, setPreview] = useState<Preview | null>(null), [loading, setLoading] = useState(false);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const endpoint = `/api/workspaces/${tenantId}/contacts/${contactId}/merge`;
  async function load(sourceId: string) {
    setLoading(true); setError(""); setPreview(null);
    const result = await crmRequest<Preview>(`${endpoint}?sourceId=${encodeURIComponent(sourceId)}`, { method: "GET" });
    setLoading(false);
    if (result.ok) setPreview(result.data); else setError(result.error);
  }
  function change(value: boolean) {
    if (busy) return;
    setOpen(value); setError(""); setPreview(null);
    if (value && preset) void load(preset.id);
  }
  async function confirm() {
    if (!preview) return;
    setBusy(true); setError("");
    const result = await crmRequest(endpoint, { method: "POST", body: { sourceId: preview.merged.id, targetVersion: preview.kept.version, sourceVersion: preview.merged.version } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setOpen(false); router.refresh();
  }
  const counts = preview ? (["links", "consents", "tasks", "notes", "deals", "values", "activities"] as const).filter((key) => preview[key] > 0) : [];
  return <Dialog open={open} onOpenChange={change}>
    {headerMenu && <ShellHeaderPortal><PhoneHeaderActions className="ms-auto lg:hidden">
      <DropdownMenu modal={false}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={shell("phoneMoreActions")} data-record-more=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52"><DropdownMenuItem className="min-h-11" onSelect={() => change(true)}><Merge aria-hidden="true" />{t("merge")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
    </PhoneHeaderActions></ShellHeaderPortal>}
    <DialogTrigger asChild>{compact
      ? <Button type="button" size="sm" variant="outline" className="min-h-11" aria-label={t("mergeNamed", { name: preset?.name ?? "" })}><Merge aria-hidden="true" />{t("suggestion")}</Button>
      : <Button className={headerMenu ? "min-h-11 max-lg:hidden" : "min-h-11"} type="button" variant="outline"><Merge aria-hidden="true" />{t("merge")}</Button>}</DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl sm:max-w-[520px]">
      <DialogHeader><DialogTitle>{t("title", { name: contactName })}</DialogTitle><DialogDescription>{t("description")}</DialogDescription></DialogHeader>
      <div className="space-y-4 text-sm">
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <RecordPicker endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={[contactId]}
          title={t("choose")} placeholder={t("searchPeople")} emptyLabel={t("noPeopleFound")}
          trigger={<Button className="min-h-11" type="button" variant="outline" size="sm">{preview ? t("change") : t("choose")}</Button>}
          onSelect={(item) => { void load(item.id); }} />
        {loading && <p className="text-muted-foreground" aria-live="polite">{t("loading")}</p>}
        {preview && <div className="space-y-3" aria-live="polite">
          <ul className="space-y-1"><li className="font-medium">{t("keeps", { name: preview.kept.name })}</li><li className="text-muted-foreground">{t("removes", { name: preview.merged.name })}</li></ul>
          <div><p className="mb-1 font-medium">{t("moves", { name: preview.kept.name })}</p>
            <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
              {preview.identifiers.moved.length > 0 && <li>{t("identifiersMoved", { count: preview.identifiers.moved.length, values: preview.identifiers.moved.map((item) => item.value).join(", ") })}</li>}
              {counts.map((key) => <li key={key}>{t(key, { count: preview[key] })}</li>)}
              {preview.notesText === "copied" && <li>{t("notesCopied")}</li>}
              {!preview.identifiers.moved.length && !counts.length && preview.notesText !== "copied" && <li>{t("nothingElse")}</li>}
            </ul></div>
          {preview.identifiers.dropped.length > 0 && <p className="text-muted-foreground">{t("identifiersDropped", { values: preview.identifiers.dropped.map((item) => item.value).join(", ") })}</p>}
          {preview.notesText === "dropped" && <p className="text-muted-foreground">{t("notesDropped")}</p>}
          <Alert><AlertDescription>{t("irreversible")}</AlertDescription></Alert>
        </div>}
      </div>
      <DialogFooter><DialogClose asChild><Button className="min-h-11" type="button" variant="ghost" disabled={busy}>{t("cancel")}</Button></DialogClose>
        <Button className="min-h-11" type="button" variant="destructive" disabled={!preview || busy} onClick={() => void confirm()}>{busy ? t("merging") : t("confirm")}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
