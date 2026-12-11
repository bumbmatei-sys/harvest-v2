/** Derived from Shadcn UI Kit item dashboard-modal3 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens; reuse approved 11 Dec 2026 for Docs import from a drive). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Check, FileText, Sheet } from "lucide-react";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useRequest } from "@/hooks/use-request";
import { docHref } from "@/lib/docs-list";
import { sourceNames } from "@/lib/files-screen";
import { phoneFormDialog } from "@/lib/phone-form";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { SourceLogo } from "@/components/office/provider-logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import type { DriveImportItem } from "@/server/docs-drive-import";

type Listing = { items: DriveImportItem[]; partial: boolean };
type Outcome = { state: "imported"; id: string } | { state: "unavailable" | "reconnect_needed" | "temporarily_unavailable" | "disabled" };
const keyOf = (item: DriveImportItem) => `${item.connectionId}:${item.ref}`;

/**
 * Import from drive: the person's own connected drives searched on the server (documents and spreadsheets only, so the command list does not filter), one file
 * chosen, then Import. The new doc is a one-time copy owned by the importer; a success toast offers Open, and any failure stays in the dialog.
 */
export function DriveImportDialog({ tenantId, folderId, open, onOpenChange }: { tenantId: string; folderId: string | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("Docs.driveImport"), format = useFormatter(), router = useRouter(), request = useRequest();
  const api = `/api/workspaces/${tenantId}/docs/drive-import`;
  const [query, setQuery] = React.useState(""), q = useDebouncedValue(query.trim(), 250);
  const [listing, setListing] = React.useState<Listing | "error" | null>(null);
  const [selected, setSelected] = React.useState<DriveImportItem | null>(null);
  // One key per chosen file: a retry after a lost answer returns the doc already made instead of a second copy.
  const [requestKey, setRequestKey] = React.useState("");
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    void request<Listing>(`${api}?${new URLSearchParams(q ? { q } : {})}`, { method: "GET" }).then((result) => {
      if (active) setListing(result.ok ? result.data : "error");
    });
    return () => { active = false; };
  }, [open, q, request, api]);

  function reset() { setQuery(""); setSelected(null); setError(""); setListing(null); setRequestKey(""); }
  function change(next: boolean) {
    if (busy) return;
    if (!next) reset();
    onOpenChange(next);
  }
  function choose(item: DriveImportItem) {
    if (selected && keyOf(selected) === keyOf(item)) return;
    setSelected(item); setRequestKey(crypto.randomUUID()); setError("");
  }
  async function importFile() {
    if (!selected) return;
    setBusy(true); setError("");
    const result = await request<Outcome>(api, { method: "POST", body: { connectionId: selected.connectionId, fileRef: selected.ref, requestKey, folderId } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    if (result.data.state !== "imported") { setError(t(result.data.state)); return; }
    const id = result.data.id, name = selected.name;
    reset(); onOpenChange(false); router.refresh();
    notify.success(t("imported", { name }), { action: { label: t("open"), onClick: () => router.push(docHref(tenantId, id)) } });
  }

  const items = listing && listing !== "error" ? listing.items : [];
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className={cn("sm:max-w-md", phoneFormDialog)} data-phone-form="" data-drive-import="">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          {/* Phones show no helper paragraphs: the line stays for screen readers. */}
          <DialogDescription className="max-lg:sr-only">{t("description")}</DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} className="-mx-2 w-auto">
          <CommandInput placeholder={t("search")} aria-label={t("search")} value={query} onValueChange={setQuery} className="max-lg:min-h-11" />
          <CommandList className="max-lg:max-h-none">
            {listing === null ? <div className="flex justify-center py-6" aria-busy="true"><Spinner /></div>
              : listing === "error" ? <p className="py-6 text-center text-sm text-muted-foreground" role="status">{t("failed")}</p>
                : <>
                  <CommandEmpty>{t("noMatch")}</CommandEmpty>
                  <CommandGroup>
                    {items.map((item) => {
                      const on = selected ? keyOf(selected) === keyOf(item) : false, Icon = item.kind === "spreadsheet" ? Sheet : FileText;
                      const source = sourceNames[item.platform];
                      return <CommandItem key={keyOf(item)} value={keyOf(item)} data-checked={on} aria-checked={on} disabled={busy}
                        className="min-h-11 lg:min-h-9" data-drive-file={item.name} onSelect={() => choose(item)}>
                        <Avatar aria-hidden="true" className="relative overflow-visible"><AvatarFallback><Icon className="size-4" /></AvatarFallback>
                          <SourceLogo source={item.platform} className="absolute -end-0.5 -bottom-0.5 size-3.5" /></Avatar>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium break-words">{item.name}</span>
                          <span className="text-muted-foreground truncate text-xs">
                            <span className="sr-only">{t("rowSource", { kind: t(item.kind), source })}</span>
                            {item.modifiedAt ? t("modified", { date: format.dateTime(new Date(item.modifiedAt), { dateStyle: "medium" }) }) : t(item.kind)}
                          </span>
                        </div>
                        <Check aria-hidden="true" className={cn("size-4 text-foreground", !on && "invisible")} />
                      </CommandItem>;
                    })}
                  </CommandGroup>
                </>}
          </CommandList>
        </Command>
        {listing && listing !== "error" && listing.partial && <p className="text-muted-foreground text-xs" role="status">{t("partial")}</p>}
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <DialogFooter className="sm:items-center sm:justify-between">
          <p className="text-muted-foreground text-xs max-lg:hidden">{selected ? selected.name : t("pick")}</p>
          <Button type="button" className="max-lg:min-h-11" disabled={!selected || busy} onClick={() => void importFile()}>{busy && <Spinner />}{t("import")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
