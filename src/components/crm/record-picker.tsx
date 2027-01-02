"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { pickerCreateRow as createRow, pickerHighlight } from "./picker-highlight";
import { useCrmRequest } from "./request";
import { sharedMessage } from "@/i18n/errors";

export type PickerItem = { id: string; label: string; hint?: string | null };

/** A search with no answer after this long is said to have failed. A later answer is still taken. */
const silentAfter = 8_000;

/**
 * Server-searched combobox. Results are tenant-scoped by the same list endpoint the
 * tables use, so a picker can never offer another workspace's record.
 */
export function RecordPicker({ endpoint, toItem, exclude = [], trigger, title, placeholder, emptyLabel, onSelect, createLabel, onCreate, createNew, align = "start", inline, onDone, noneLabel }: {
  endpoint: string; toItem: (row: Record<string, unknown>) => PickerItem; exclude?: string[];
  trigger?: React.ReactNode; title: string; placeholder: string; emptyLabel: string;
  onSelect: (item: PickerItem) => Promise<string | null> | void;
  createLabel?: (query: string) => string; onCreate?: (query: string) => Promise<string | null>;
  /** "New …", always there and always first, also when there is nothing to pick (founder: a picker never ends in "none yet"). What was typed
   *  in the search is passed on as the name. With `onCreate`, its "Create 'name'" row takes this place once a name is typed. */
  createNew?: { label: string; onSelect: (name: string) => void };
  align?: "start" | "end";
  /** Draw the search in place (inside a drawer or dialog) instead of behind a trigger; `onDone` closes what holds it. */
  inline?: boolean; onDone?: () => void;
  /** Said instead of `emptyLabel` when nothing was typed and there is nothing to pick. */
  noneLabel?: string;
}) {
  const crmRequest = useCrmRequest();
  const t = useTranslations("Crm"), shell = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [items, setItems] = useState<PickerItem[]>([]);
  const [loading, setLoading] = useState(Boolean(inline)), [error, setError] = useState(""), [busy, setBusy] = useState(false), [failed, setFailed] = useState("");
  const silence = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), request = useRef(0);
  function search(value: string) {
    const ticket = ++request.current;
    setLoading(true); setError(""); setFailed("");
    clearTimeout(timer.current); clearTimeout(silence.current);
    timer.current = setTimeout(async () => {
      silence.current = setTimeout(() => { if (ticket !== request.current) return; setLoading(false); setItems([]); setFailed(sharedMessage("Errors.couldNotConnectPleaseTryAgain")); }, silentAfter);
      const result = await crmRequest<{ rows: Record<string, unknown>[] }>(`${endpoint}${endpoint.includes("?") ? "&" : "?"}${new URLSearchParams(value.trim() ? { q: value.trim() } : {})}`, { method: "GET" });
      if (ticket !== request.current) return;
      clearTimeout(silence.current); setLoading(false); setFailed("");
      if (!result.ok) { setItems([]); setFailed(result.error); return; }
      setItems(result.data.rows.map(toItem));
    }, value ? 200 : 0);
  }
  async function run(action: () => Promise<string | null> | void) {
    setBusy(true); setError("");
    const failure = await action();
    setBusy(false);
    if (failure) setError(failure); else { setOpen(false); setQuery(""); onDone?.(); }
  }
  const visible = items.filter((item) => !exclude.includes(item.id));
  // Against every answer, the ones left out too: somebody already chosen is not offered as new.
  const exact = items.some((item) => item.label.trim().toLowerCase() === query.trim().toLowerCase());
  // Drawn in place, there is no popover to open: search once when it appears.
  useEffect(() => {
    const first = inline ? setTimeout(() => search(""), 0) : undefined;
    return () => { clearTimeout(first); clearTimeout(timer.current); clearTimeout(silence.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
  }, []);
  // Never before the search has answered: a name that is already there would be made a second time.
  const creating = Boolean(onCreate && createLabel && query.trim() && !exact && !loading && !failed);
  const name = query.trim();
  // Somebody already chosen who matches what is typed is said above "Create", so part of their name does not make them a second time.
  const chosen = name && !loading ? items.filter((item) => exclude.includes(item.id) && item.label.toLowerCase().includes(name.toLowerCase())) : [];
  const nothing = !visible.length && !creating;
  const [active, setActive] = useState(""), [moved, setMoved] = useState(false);
  const highlighted = pickerHighlight({ active, moved, ids: visible.map((item) => item.id), creates: creating || Boolean(createNew) });
  // Going to the "New …" row with the pointer. The list replaces a row's own onPointerMove with its own, so this listens on the way down.
  const point = () => setMoved(true);
  // The list moves its own mark to its first row, "New …" included, on every typed letter, and takes `value` over again only when that changes:
  // so nothing is marked from here while a search is under way, and the row to take is handed over anew once it has settled.
  const list = <Command shouldFilter={false} label={title} value={loading ? "" : highlighted} onValueChange={setActive} onPointerMoveCapture={(event) => { if (loading) event.stopPropagation(); }} onKeyDown={(event) => {
    // While a search is under way the rows are the last search's: no key takes or marks one of them, and the pointer marks none and takes none
    // (above and below). They are not disabled: the list drops its highlight from a disabled row and does not give it back.
    if (loading) { if (["Enter", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) event.preventDefault(); return; }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") setMoved(true);
  }} className={inline ? "h-auto rounded-xl border" : undefined}>
    <CommandInput value={query} onValueChange={(value) => { setQuery(value); setMoved(false); setActive(""); search(value); }} placeholder={placeholder} disabled={busy} wrapperClassName="shrink-0 max-lg:h-11" className="max-lg:h-11" />
    {chosen.length > 0 && <div role="status">{chosen.map((item) => <p key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-muted-foreground"><span className="min-w-0 truncate">{item.label}</span><span className="shrink-0 text-xs">{t("alreadyChosen")}</span></p>)}</div>}
    <CommandList aria-busy={loading} className={nothing && !createNew ? "hidden" : undefined}>
      {(creating || createNew) && <><CommandGroup>
        {onCreate && createLabel && creating
          ? <CommandItem value={createRow} data-create-new="" className="min-h-11 lg:min-h-8" disabled={busy} onPointerMoveCapture={point} onSelect={() => void run(() => onCreate(name))}><Plus aria-hidden="true" />{createLabel(name)}</CommandItem>
          : createNew && <CommandItem value={createRow} data-create-new="" className="min-h-11 lg:min-h-8" disabled={busy} onPointerMoveCapture={point} onSelect={() => { setOpen(false); createNew.onSelect(name); }}>
            <Plus aria-hidden="true" /><span className="min-w-0 truncate">{name ? t("createNamed", { label: createNew.label, name }) : createNew.label}</span></CommandItem>}
      </CommandGroup>{visible.length > 0 && <CommandSeparator />}</>}
      {/* The last search's rows while a new one runs: seen, and no tap takes one for what is about to show. */}
      {visible.length > 0 && <CommandGroup className={loading ? "pointer-events-none opacity-65" : undefined}>
        {visible.map((item) => <CommandItem key={item.id} value={item.id} className={inline ? "min-h-11" : "max-lg:min-h-11"} disabled={busy} onSelect={() => void run(() => onSelect(item))}>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>{item.hint && <span className="ml-2 truncate text-xs text-muted-foreground">{item.hint}</span>}
        </CommandItem>)}
      </CommandGroup>}
    </CommandList>
    {/* Said beside the list: a listbox may hold only options, and an empty list is hidden. A failed search never says there is nothing. */}
    {error && <p role="alert" className="px-3 py-2 text-xs text-destructive">{error}</p>}
    {failed && <div className="flex flex-col items-center gap-2 px-3 py-3 text-center">
      <p role="alert" className="text-xs text-destructive">{failed}</p>
      {/* Enter here is the button's own, not the list's. */}
      <Button type="button" variant="outline" size="sm" className="max-lg:min-h-11" onKeyDown={(event) => event.stopPropagation()}
        onClick={(event) => { event.currentTarget.closest("[cmdk-root]")?.querySelector("input")?.focus(); search(query); }}>{shell("phoneSearchRetry")}</Button>
    </div>}
    {loading && visible.length > 0 && <p role="status" className="px-3 py-2 text-center text-xs text-muted-foreground">{t("searching")}</p>}
    {nothing && !failed && !chosen.length && <p role="status" className="px-3 py-6 text-center text-sm text-muted-foreground">{loading ? t("searching") : (!name && noneLabel) || emptyLabel}</p>}
  </Command>;
  if (inline) return list;
  return <Popover open={open} onOpenChange={(value) => { setOpen(value); if (value) { setMoved(false); setActive(""); search(query); } }}>
    <PopoverTrigger asChild>{trigger}</PopoverTrigger>
    <PopoverContent align={align} className="w-[min(20rem,calc(100vw-2rem))] p-0">
      {list}
    </PopoverContent>
  </Popover>;
}
