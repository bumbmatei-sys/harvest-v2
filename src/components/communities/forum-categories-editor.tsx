/** Derived from Shadcn UI Kit item list-block29 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Hash, MoreHorizontal } from "lucide-react";

import { ChannelList, ChannelRow, NewChannelRow, channelCard } from "@/components/communities/channel-row";
import { useDrawerFlush } from "@/components/communities/drawer-flush";
import { useCrmRequest } from "@/components/crm/request";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type ForumCategory = { id: string; name: string; emoji: string | null; hostsOnly: boolean; posts: number };

const tones = ["rose", "violet", "green", "orange", "teal", "sky"] as const;

/** Owner setup for forum categories (the community editor's Channels drawer). Each change saves immediately. */
export function ForumCategoriesEditor({ endpoint, initial, writable, title }: { endpoint: string; initial: ForumCategory[]; writable: boolean; title: string }) {
  const t = useTranslations("ForumCategories"), request = useCrmRequest(), base = `${endpoint}/categories`;
  const [items, setItems] = useState<ForumCategory[]>(initial), [error, setError] = useState(""), [busy, setBusy] = useState(false), [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null), [adding, setAdding] = useState(false);
  // The list is read again after a drawer closes; one opened before that answered takes the new rows when they arrive.
  const given = JSON.stringify(initial), [seen, setSeen] = useState(given);
  if (given !== seen) { setSeen(given); setItems(initial); }
  async function load() { const r = await request<ForumCategory[]>(base, { method: "GET" }); if (r.ok) setItems(r.data); else setError(r.error); }
  async function act(path: string, method: string, body?: unknown) {
    setBusy(true); setError(""); const r = await request(path, { method, body });
    // After a refusal the screen keeps what was typed, so it is not read again.
    if (r.ok) await load(); else setError(r.error); setBusy(false); return r.ok;
  }
  const save = (c: ForumCategory, next: Partial<ForumCategory>) => { const v = { ...c, ...next };
    return act(`${base}/${c.id}`, "PATCH", { name: v.name.trim(), emoji: v.emoji?.trim() || null, hostsOnly: v.hostsOnly }); };
  // The server moves one place at a time; the list shows the new order at once.
  async function move(id: string, by: number) {
    setBusy(true); setError("");
    setItems((list) => { const next = [...list], from = next.findIndex((c) => c.id === id); next.splice(from + by, 0, ...next.splice(from, 1)); return next; });
    for (let step = 0; step < Math.abs(by); step++) {
      const r = await request(`${base}/${id}`, { method: "PATCH", body: { direction: by > 0 ? "down" : "up" } });
      if (!r.ok) { setError(r.error); break; }
    }
    await load(); setBusy(false);
  }
  // One add at a time: a second ask (Enter, then Done) waits for the one on its way.
  const sending = useRef<Promise<boolean> | null>(null);
  function add() {
    sending.current ??= act(base, "POST", { name: name.trim(), hostsOnly: false }).then((ok) => { if (ok) { setName(""); setAdding(false); } return ok; }).finally(() => { sending.current = null; });
    return sending.current;
  }
  useDrawerFlush(async () => {
    const renamed = items.find((c) => c.id === editing);
    // An emptied name is not a change anyone meant to keep.
    if (renamed?.name.trim() && !(await save(renamed, {}))) return false;
    return adding && name.trim() ? add() : true;
  });
  const edit = (id: string, next: Partial<ForumCategory>) => setItems((list) => list.map((c) => c.id === id ? { ...c, ...next } : c));

  return (
    <section className="space-y-2" aria-label={title}>
      <h3 className="px-3 text-[13px] font-semibold text-muted-foreground">{title}</h3>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className={channelCard}>
        <ChannelList aria-label={t("list")} ids={items.map((c) => c.id)} onMove={(id, by) => void move(id, by)}>
          {items.map((c, i, all) => {
            const label = c.name.trim() || t("nameFor", { number: i + 1 });
            return <ChannelRow key={c.id} id={c.id} emoji={c.emoji} icon={Hash} tone={tones[i % tones.length]} name={c.name} sub={t(c.hostsOnly ? "hostsOnly" : "everyone")}
              drag={writable && !busy && all.length > 1 ? t("drag", { name: label }) : undefined}
              menu={writable && editing !== c.id ? <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11 rounded-full" disabled={busy} aria-label={t("actionsFor", { name: label })}><MoreHorizontal /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem className="min-h-11" onSelect={() => setEditing(c.id)}>{t("edit")}</DropdownMenuItem>
                  <DropdownMenuCheckboxItem className="min-h-11" checked={c.hostsOnly} onCheckedChange={(on) => void save(c, { hostsOnly: on })}>{t("hostsOnly")}</DropdownMenuCheckboxItem>
                  <DropdownMenuItem className="min-h-11" disabled={i === 0} onSelect={() => void move(c.id, -1)}>{t("moveUp", { name: label })}</DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11" disabled={i === all.length - 1} onSelect={() => void move(c.id, 1)}>{t("moveDown", { name: label })}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="min-h-11" variant="destructive" disabled={c.posts > 0 || all.length <= 1} onSelect={() => void act(`${base}/${c.id}`, "DELETE")}>{t("delete", { name: label })}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu> : undefined}>
              {editing === c.id ? <form className="flex min-w-0 flex-1 flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setEditing(null); if (c.name.trim()) void save(c, {}).then((ok) => { if (!ok) setEditing(c.id); }); else void load(); }}>
                <Input className="min-h-11 w-16" value={c.emoji ?? ""} maxLength={16} disabled={busy} aria-label={t("emojiFor", { name: c.name })} onChange={(e) => edit(c.id, { emoji: e.target.value })} />
                <Input className="min-h-11 min-w-32 flex-1" value={c.name} maxLength={60} disabled={busy} aria-label={t("nameFor", { number: i + 1 })} autoFocus onChange={(e) => edit(c.id, { name: e.target.value })} />
                <Button type="submit" variant="outline" className="min-h-11" disabled={busy}>{t("done")}</Button>
              </form> : undefined}
            </ChannelRow>;
          })}
        </ChannelList>
        {writable && items.length < 30 && (adding ? <form className="flex flex-wrap gap-2 py-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void add(); }}>
          <Label htmlFor="community-new-channel" className="w-full px-1">{t("newName")}</Label>
          <Input id="community-new-channel" className="min-h-11 min-w-32 flex-1" value={name} maxLength={60} disabled={busy} autoFocus onChange={(e) => setName(e.target.value)} />
          <Button type="submit" className="min-h-11" disabled={busy || !name.trim()}>{t("add")}</Button>
        </form> : <NewChannelRow label={t("newChannel")} disabled={busy} onClick={() => setAdding(true)} />)}
      </div>
    </section>
  );
}
