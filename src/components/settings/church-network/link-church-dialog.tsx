/** Derived from Shadcn UI Kit item dashboard-modal3 (premium), registry retrieved 2026-12-10, approved 2026-12-05 (public catalog screens; reuse approved 10 Dec 2026 for the church network screens). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useRequest } from "@/hooks/use-request";
import { churchPlace, directoryState, type ChurchLink, type DirectoryChurch } from "@/lib/church-network-ui";
import { phoneFormDialog } from "@/lib/phone-form";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { firstCharacter } from "@/lib/initials";

type Search = { items: DirectoryChurch[] } | "unavailable" | "error" | null;

/**
 * Link a church: search the verified church directory and ask one church's owner to link. The request goes to the church network route; a 409
 * (this ministry has no published public name) stays in the dialog with the way to the ministry page.
 */
export function LinkChurchDialog({ tenantId, open, links, onOpenChange, onRequested }: {
  tenantId: string; open: boolean; links: readonly ChurchLink[]; onOpenChange: (open: boolean) => void; onRequested: (name: string) => void;
}) {
  const t = useTranslations("ChurchNetworkSettings.link"), request = useRequest();
  const [query, setQuery] = React.useState(""), name = useDebouncedValue(query.trim(), 250);
  const [search, setSearch] = React.useState<Search>(null);
  const [selected, setSelected] = React.useState<DirectoryChurch | null>(null);
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState<{ text: string; needsName: boolean } | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/public/churches?${new URLSearchParams(name ? { name } : {})}`, { cache: "no-store", signal: controller.signal });
        const next: Search = response.status === 404 ? "unavailable" : response.ok ? await response.json() as { items: DirectoryChurch[] } : "error";
        if (!controller.signal.aborted) setSearch(next);
      } catch { if (!controller.signal.aborted) setSearch("error"); }
    })();
    return () => controller.abort();
  }, [open, name]);

  function change(next: boolean) {
    if (busy) return;
    if (!next) { setQuery(""); setSelected(null); setError(null); setSearch(null); }
    onOpenChange(next);
  }
  async function send() {
    if (!selected) return;
    setBusy(true); setError(null);
    const result = await request(`/api/workspaces/${tenantId}/church-network`, { method: "POST", body: { childId: selected.ministryId } });
    setBusy(false);
    if (!result.ok) { setError({ text: result.status === 409 ? t("needsName") : result.error, needsName: result.status === 409 }); return; }
    const sent = selected.name;
    setQuery(""); setSelected(null); setSearch(null); onOpenChange(false); onRequested(sent);
  }

  const items = search && typeof search === "object" ? search.items.filter((church) => directoryState(church.ministryId, links, tenantId) !== "self") : [];
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className={cn("sm:max-w-md", phoneFormDialog)} data-phone-form="" data-link-church-dialog="">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} className="-mx-2 w-auto">
          <CommandInput placeholder={t("search")} aria-label={t("search")} value={query} onValueChange={setQuery} className="max-lg:min-h-11" />
          <CommandList className="max-lg:max-h-none">
            {search === null ? <div className="flex justify-center py-6" aria-busy="true"><Spinner /></div>
              : search === "unavailable" ? <p className="py-6 text-center text-sm text-muted-foreground" role="status">{t("unavailable")}</p>
                : search === "error" ? <p className="py-6 text-center text-sm text-muted-foreground" role="status">{t("failed")}</p>
                  : <>
                    <CommandEmpty>{t("noMatch")}</CommandEmpty>
                    <CommandGroup>
                      {items.map((church) => {
                        const state = directoryState(church.ministryId, links, tenantId), place = churchPlace(church), chosen = selected?.ministryId === church.ministryId;
                        return <CommandItem key={church.ministryId} value={church.ministryId} data-checked={chosen} aria-checked={chosen} disabled={state !== null || busy}
                          className="min-h-11 lg:min-h-9" data-directory-church={church.name} onSelect={() => setSelected(chosen ? null : church)}>
                          <Avatar aria-hidden="true"><AvatarFallback>{firstCharacter(church.name)}</AvatarFallback></Avatar>
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="font-medium break-words">{church.name}</span>
                            {(state || place) && <span className="text-muted-foreground truncate text-xs">{state ? t(`states.${state}`) : place}</span>}
                          </div>
                          <Check aria-hidden="true" className={cn("size-4 text-foreground", !chosen && "invisible")} />
                        </CommandItem>;
                      })}
                    </CommandGroup>
                  </>}
          </CommandList>
        </Command>
        {error && <Alert variant="destructive" role="alert" data-link-error=""><AlertDescription>
          {error.text}
          {error.needsName && <Button asChild variant="link" className="h-auto p-0 max-lg:min-h-11"><Link href="?settings=ministry/church" prefetch={false}>{t("openMinistryPage")}</Link></Button>}
        </AlertDescription></Alert>}
        <DialogFooter className="sm:items-center sm:justify-between">
          <p className="text-muted-foreground text-xs">{selected ? selected.name : t("pick")}</p>
          <Button type="button" disabled={!selected || busy} onClick={() => void send()}>{busy && <Spinner />}{t("send")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
