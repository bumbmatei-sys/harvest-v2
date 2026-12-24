"use client";

import { useState } from "react";
import { MessageSquare, MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ChannelList, ChannelRow, NewChannelRow, channelCard } from "@/components/communities/channel-row";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { ChatChannelSetting } from "@/lib/chat-view";
import type { CommunityMember } from "../community-editor";
import { ChannelSheet, chatChannelCall, newChannel } from "./channel-sheet";

export type ChatSettings = { enabled: boolean; dmPolicy: "channels_only" | "members"; channels: ChatChannelSetting[] };

export function ChatChannelsEditor({ slug, initial, members }: {
  slug: string;
  initial: ChatSettings;
  members: CommunityMember[];
}) {
  const t = useTranslations("CommunityChat"), router = useRouter();
  const base = `/api/communities/${slug}/chat`;
  const [settings, setSettings] = useState(initial);
  const [sheet, setSheet] = useState<ChatChannelSetting>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = settings.channels.filter(channel => !channel.archived);
  const channels = [...active, ...settings.channels.filter(channel => channel.archived)];

  async function call(path: string, method: string, body: unknown) {
    setError("");
    const response = await chatChannelCall(base, path, method, body);
    if (!response.ok) { setError(t(response.key)); return null; }
    return response.result;
  }

  async function reorder(id: string, by: number) {
    if (busy) return;
    const ids = active.map(channel => channel.id), position = ids.indexOf(id);
    if (!ids[position + by]) return;
    ids.splice(position + by, 0, ...ids.splice(position, 1));
    setBusy(true);
    try {
      if (!await call("/channels/reorder", "PUT", { ids })) return;
      setSettings(value => ({ ...value, channels: [...ids.map((id, index) => ({ ...active.find(channel => channel.id === id)!, position: index + 1 })),
        ...value.channels.filter(channel => channel.archived)] }));
      router.refresh();
    } catch { setError(t("actionFailed")); }
    finally { setBusy(false); }
  }

  async function toggle(enabled: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (!await call("/settings", "PUT", { chatEnabled: enabled, dmPolicy: settings.dmPolicy })) return;
      setSettings(value => ({ ...value, enabled }));
      router.refresh();
    } catch { setError(t("actionFailed")); }
    finally { setBusy(false); }
  }

  const open = (channel: ChatChannelSetting) => { setError(""); setSheet(channel); };
  return <div className="space-y-2">
    {!sheet && error && <Alert role="alert" variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className={channelCard}>
      <label className="flex min-h-14 items-center justify-between gap-3 border-b border-[var(--hv-row-line)] text-[15px] last:border-b-0">{t("enableChat")}
        <Switch checked={settings.enabled} disabled={busy} onCheckedChange={value => void toggle(value)} /></label>
      {settings.enabled && <>
        <ChannelList ids={channels.map(channel => channel.id)} onMove={(id, by) => void reorder(id, by)}>
          {channels.map(channel => {
            const index = active.findIndex(item => item.id === channel.id);
            return <ChannelRow key={channel.id} id={channel.id} emoji={channel.emoji} icon={MessageSquare} tone="blue" drag={!channel.archived && !busy && active.length > 1 ? t("drag", { name: channel.name }) : undefined}
              sub={channel.archived ? t("archived") : channel.posting === "hosts" ? t("hostsCanPost") : channel.accessMode === "invite" ? t("people", { count: channel.userIds.length }) : t("everyone")}
              name={<button type="button" className="relative block w-full truncate text-start outline-none after:absolute after:inset-x-0 after:-top-2 after:-bottom-5 focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={() => open(channel)}>{channel.name}</button>}
              menu={!channel.archived && <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11 rounded-full" disabled={busy} aria-label={t("actionsFor", { name: channel.name })}><MoreHorizontal /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem className="min-h-11" onSelect={() => open(channel)}>{t("rename")}</DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11" disabled={index < 1} onSelect={() => void reorder(channel.id, -1)}>{t("moveUp", { name: channel.name })}</DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11" disabled={index === active.length - 1} onSelect={() => void reorder(channel.id, 1)}>{t("moveDown", { name: channel.name })}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>} />;
          })}
        </ChannelList>
        <NewChannelRow label={t("newChat")} disabled={busy || active.length >= 30} onClick={() => open(newChannel(Math.max(0, ...active.map(channel => channel.position)) + 1))} />
      </>}
    </div>
    {sheet && <ChannelSheet key={sheet.id || "new"} base={base} channel={sheet} members={members} open onOpenChange={open => { if (!open) setSheet(undefined); }}
      onSaved={entry => {
        setSettings(value => ({ ...value, channels: [...value.channels.filter(channel => channel.id !== entry.id), entry].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)) }));
        setSheet(undefined);
        router.refresh();
      }} />}
  </div>;
}
