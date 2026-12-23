/** Derived from Shadcn UI Kit item list-block29 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { MoreHorizontal } from "lucide-react";

import { ChannelRow, NewChannelRow, channelCard } from "@/components/communities/channel-row";
import { useCrmRequest } from "@/components/crm/request";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

export type ForumCategory = { id: string; name: string; emoji: string | null; hostsOnly: boolean; posts: number };

/** Owner setup for forum categories (the community editor's Channels drawer). Each change saves immediately. */
export function ForumCategoriesEditor({ endpoint, initial, writable, title }: { endpoint: string; initial: ForumCategory[]; writable: boolean; title: string }) {
  const t = useTranslations("ForumCategories"), request = useCrmRequest(), base = `${endpoint}/categories`;
  const [items, setItems] = useState<ForumCategory[]>(initial), [error, setError] = useState(""), [busy, setBusy] = useState(false), [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null), [adding, setAdding] = useState(false);
  async function load() { const r = await request<ForumCategory[]>(base, { method: "GET" }); if (r.ok) setItems(r.data); else setError(r.error); }
  async function act(path: string, method: string, body?: unknown) {
    setBusy(true); setError(""); const r = await request(path, { method, body }); if (!r.ok) setError(r.error); await load(); setBusy(false); return r.ok;
  }
  const save = (c: ForumCategory, next: Partial<ForumCategory>) => { const v = { ...c, ...next };
    return act(`${base}/${c.id}`, "PATCH", { name: v.name.trim(), emoji: v.emoji?.trim() || null, hostsOnly: v.hostsOnly }); };
  const edit = (id: string, next: Partial<ForumCategory>) => setItems((list) => list.map((c) => c.id === id ? { ...c, ...next } : c));

  return (
    <section className="space-y-2" aria-label={title}>
      <h3 className="px-3 text-[13px] font-semibold text-muted-foreground">{title}</h3>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className={channelCard}>
        <ul aria-label={t("list")}>
          {items.map((c, i, all) => {
            const label = c.name.trim() || t("nameFor", { number: i + 1 });
            return <ChannelRow key={c.id} emoji={c.emoji} name={c.name}
              sub={c.hostsOnly ? <><span>{t("hostsOnly")}</span><span aria-hidden="true" className="mx-1.5 inline-block size-1 rounded-full bg-current align-middle" />{t("posts", { count: c.posts })}</> : t("posts", { count: c.posts })}
              menu={writable && editing !== c.id ? <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11 rounded-full" disabled={busy} aria-label={t("actionsFor", { name: label })}><MoreHorizontal /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem className="min-h-11" onSelect={() => setEditing(c.id)}>{t("edit")}</DropdownMenuItem>
                  <DropdownMenuCheckboxItem className="min-h-11" checked={c.hostsOnly} onCheckedChange={(on) => void save(c, { hostsOnly: on })}>{t("hostsOnly")}</DropdownMenuCheckboxItem>
                  <DropdownMenuItem className="min-h-11" disabled={i === 0} onSelect={() => void act(`${base}/${c.id}`, "PATCH", { direction: "up" })}>{t("moveUp", { name: label })}</DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11" disabled={i === all.length - 1} onSelect={() => void act(`${base}/${c.id}`, "PATCH", { direction: "down" })}>{t("moveDown", { name: label })}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="min-h-11" variant="destructive" disabled={c.posts > 0 || all.length <= 1} onSelect={() => void act(`${base}/${c.id}`, "DELETE")}>{t("delete", { name: label })}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu> : undefined}>
              {editing === c.id ? <form className="flex min-w-0 flex-1 flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setEditing(null); if (c.name.trim()) void save(c, {}); else void load(); }}>
                <Input className="min-h-11 w-16" value={c.emoji ?? ""} maxLength={16} disabled={busy} aria-label={t("emojiFor", { name: c.name })} onChange={(e) => edit(c.id, { emoji: e.target.value })} />
                <Input className="min-h-11 min-w-32 flex-1" value={c.name} maxLength={60} disabled={busy} aria-label={t("nameFor", { number: i + 1 })} autoFocus onChange={(e) => edit(c.id, { name: e.target.value })} />
                <Button type="submit" variant="outline" className="min-h-11" disabled={busy}>{t("done")}</Button>
              </form> : undefined}
            </ChannelRow>;
          })}
        </ul>
        {writable && items.length < 30 && (adding ? <form className="flex flex-wrap gap-2 py-2" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return;
          void act(base, "POST", { name: name.trim(), hostsOnly: false }).then((ok) => { if (ok) { setName(""); setAdding(false); } }); }}>
          <Input className="min-h-11 min-w-32 flex-1" value={name} maxLength={60} disabled={busy} aria-label={t("newName")} autoFocus onChange={(e) => setName(e.target.value)} />
          <Button type="submit" className="min-h-11" disabled={busy || !name.trim()}>{t("add")}</Button>
        </form> : <NewChannelRow label={t("newChannel")} disabled={busy} onClick={() => setAdding(true)} />)}
      </div>
    </section>
  );
}
