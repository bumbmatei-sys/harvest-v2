/** Derived from Shadcn UI Kit item dashboard-modal3 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens; reuse approved 10 Dec 2026 for the Live screens). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Check, FileText, FileX, Plus } from "lucide-react";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useRequest } from "@/hooks/use-request";
import { phoneFormDialog } from "@/lib/phone-form";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

export type NotesDoc = { id: string; title: string };
type ListedDoc = NotesDoc & { kind: string; ownerName: string };

/**
 * Choose the document used as a stream's sermon notes: the ministry's documents from the docs list route (its own search, so the command list does not
 * filter; without a search the top-level documents), one choice, then Use as notes. The caller saves the choice through the Live event route; members
 * see nothing until the read-only copy is published.
 */
export function LiveNotesPicker({ tenantId, open, chosen, onOpenChange, allowNone, onChoose }: {
  tenantId: string; open: boolean; chosen: string | null; onOpenChange: (open: boolean) => void;
} & ({ allowNone: true; onChoose: (doc: NotesDoc | null) => Promise<string | void> } | { allowNone?: false; onChoose: (doc: NotesDoc) => Promise<string | void> })) {
  const t = useTranslations("CommunityLive.editor.notesPicker"), request = useRequest();
  const [query, setQuery] = React.useState(""), q = useDebouncedValue(query.trim(), 250);
  const [docs, setDocs] = React.useState<NotesDoc[] | "error" | null>(null);
  const [selected, setSelected] = React.useState<NotesDoc | "none" | null>(null);
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    void request<{ docs: ListedDoc[] }>(`/api/workspaces/${tenantId}/docs?${new URLSearchParams(q ? { q } : {})}`, { method: "GET" }).then((result) => {
      if (!active) return;
      setDocs(result.ok ? result.data.docs.filter((doc) => doc.kind === "document").map(({ id, title }) => ({ id, title })) : "error");
    });
    return () => { active = false; };
  }, [open, q, request, tenantId]);

  // "New document": a blank one, chosen straight away; the person only has to use it (or keep looking).
  async function create() {
    if (busy) return;
    setBusy(true); setError("");
    const title = query.trim().slice(0, 200);
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/docs`, { method: "POST", body: { title } });
    setBusy(false);
    if (!result.ok) { setError(result.status === 403 ? t("noCreate") : result.error); return; }
    const made = { id: result.data.id, title };
    setDocs((list) => [made, ...(Array.isArray(list) ? list.filter((doc) => doc.id !== made.id) : [])]);
    setSelected(made);
  }

  function change(next: boolean) {
    if (busy) return;
    if (!next) { setQuery(""); setSelected(null); setError(""); setDocs(null); }
    onOpenChange(next);
  }
  async function use() {
    if (!selected) return;
    setBusy(true); setError("");
    const failed = selected === "none" ? await (onChoose as (doc: NotesDoc | null) => Promise<string | void>)(null) : await onChoose(selected);
    setBusy(false);
    if (failed) { setError(failed); return; }
    setQuery(""); setSelected(null); setDocs(null); onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className={cn("sm:max-w-md", phoneFormDialog)} data-phone-form="" data-live-notes-picker="">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} className="-mx-2 w-auto">
          <CommandInput placeholder={t("search")} aria-label={t("search")} value={query} onValueChange={setQuery} className="max-lg:min-h-11" />
          <CommandList className="max-lg:max-h-none">
            <CommandGroup forceMount>
              <CommandItem value="create-new" forceMount data-create-new="" disabled={busy} className="min-h-11 lg:min-h-9" onSelect={() => void create()}>
                <Plus aria-hidden="true" className="size-4" /><span className="min-w-0 truncate">{t("newDocument")}</span></CommandItem>
            </CommandGroup>
            {docs === null ? <div className="flex justify-center py-6" aria-busy="true"><Spinner /></div>
              : docs === "error" ? <p className="py-6 text-center text-sm text-muted-foreground" role="status">{t("failed")}</p>
                : <>
                  {query.trim() && <CommandEmpty>{t("noMatch")}</CommandEmpty>}
                  <CommandGroup>
                    {allowNone && chosen !== null && <CommandItem value="none" data-checked={selected === "none"} aria-checked={selected === "none"} disabled={busy} className="min-h-11 lg:min-h-9" data-notes-none="" onSelect={() => setSelected("none")}>
                      <Avatar aria-hidden="true"><AvatarFallback><FileX className="size-4" /></AvatarFallback></Avatar>
                      <span className="min-w-0 flex-1 font-medium">{t("none")}</span>
                      <Check aria-hidden="true" className={cn("size-4 text-foreground", selected !== "none" && "invisible")} />
                    </CommandItem>}
                    {docs.map((doc) => {
                      const on = selected ? selected !== "none" && selected.id === doc.id : chosen === doc.id;
                      return <CommandItem key={doc.id} value={doc.id} data-checked={on} aria-checked={on} disabled={busy}
                        className="min-h-11 lg:min-h-9" data-notes-doc={doc.title} onSelect={() => setSelected(doc)}>
                        <Avatar aria-hidden="true"><AvatarFallback><FileText className="size-4" /></AvatarFallback></Avatar>
                        <span className="min-w-0 flex-1 font-medium break-words">{doc.title || t("untitled")}</span>
                        <Check aria-hidden="true" className={cn("size-4 text-foreground", !on && "invisible")} />
                      </CommandItem>;
                    })}
                  </CommandGroup>
                </>}
          </CommandList>
        </Command>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <DialogFooter className="sm:items-center sm:justify-between">
          <p className="text-muted-foreground text-xs">{selected === "none" ? t("none") : selected ? selected.title || t("untitled") : t("pick")}</p>
          <Button type="button" disabled={!selected || busy || (selected !== "none" && selected.id === chosen)} onClick={() => void use()}>{busy && <Spinner />}{t("use")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
