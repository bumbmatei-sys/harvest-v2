/** Layout and behaviour modelled on bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): app/(auth)/chats/components/chats-view.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";

import { heldPoll } from "@/lib/session-held";
import { useSignedInAgain } from "@/hooks/use-signed-in-again";
import { DockCreate } from "@/components/communities/phone/dock-create";

import { useEffect, useRef, useState } from "react";
import { MoreVertical, Plus, Users, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useChatUnreadBadge } from "@/components/communities/community-shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useBackLayer } from "@/hooks/use-back-layer";
import { mergedHistoryState } from "@/lib/back-layers";
import { usePolling } from "@/hooks/use-polling";
import { channelInput, channelMutes } from "@/lib/chat";
import { chatUnreadTotal, type ChatAccess, type ChatChannel, type ChatChannelSetting } from "@/lib/chat-view";
import type { DirectoryMember } from "@/server/community-forum";
import type { HiddenChatMember } from "@/server/community-chat";
import { cn } from "@/lib/utils";
import { ChatHeader } from "./chat-header";
import { ChatViewTabs } from "./chat-view-tabs";
import { ChannelList, type ChannelManage } from "./channel-list";
import { PhoneChannels } from "./phone-channels";
import { ChannelSheet, chatChannelCall, newChannel } from "./channel-sheet";
import { emptyChatDraft, type ChatDraft } from "./chat-composer";
import { MessagePane } from "./message-pane";
import { useOnline, useWindowFocused } from "./message-list";

const fromSetting = (setting: ChatChannelSetting, previous?: ChatChannel): ChatChannel => ({
  id: setting.id, name: setting.name, emoji: setting.emoji, description: setting.description, position: setting.position, archived: setting.archived,
  minRole: setting.minRole, posting: setting.posting, accessMode: setting.accessMode,
  latestRev: previous?.latestRev ?? "0", mute: previous?.mute ?? "none", unread: previous?.unread ?? 0, mentions: previous?.mentions ?? 0,
});
const inOrder = (list: ChatChannelSetting[]) => list.filter(item => !item.archived).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

const onPhone = () => window.matchMedia("(max-width: 1023px)").matches;
/** Writes (or removes) the open channel in the address, without a page change or a new history entry. */
function writeChannel(id: string | undefined) {
  const url = new URL(window.location.href);
  if ((url.searchParams.get("channel") ?? undefined) === id) return;
  if (id) url.searchParams.set("channel", id);
  else url.searchParams.delete("channel");
  window.history.replaceState(mergedHistoryState(window.history.state), "", url);
}

export function ChatLayout({ slug, me, access, initial, initialChannel, members, memberCount, hidden = [], manage: initialManage, initialDmUnread = 0, previews = {} }: {
  /** The newest message of each channel, for the phone list. */
  previews?: Record<string, string>;
  slug: string;
  me: string;
  access: ChatAccess;
  initial: ChatChannel[];
  initialChannel?: string;
  members: DirectoryMember[];
  /** How many belong, also beyond those read. */
  memberCount: number;
  /** Private and unlisted members: id and role only, used to keep a role on a message author. Never listed or counted. */
  hidden?: HiddenChatMember[];
  /** Channel settings, present only when the server allows this member to manage channels. */
  manage?: ChatChannelSetting[];
  /** Conversations with unread messages, for the Messages tab. */
  initialDmUnread?: number;
}) {
  const t = useTranslations("CommunityChat"), tPhone = useTranslations("CommunityPhone.chat");
  const base = `/api/communities/${slug}/chat`;
  const [channels, setChannels] = useState(initial);
  const [dmUnread, setDmUnread] = useState(initialDmUnread);
  const updateBadge = useChatUnreadBadge();
  useEffect(() => updateBadge(chatUnreadTotal(channels)), [channels, updateBadge]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selected, setSelected] = useState(initialChannel);
  const [showMobileThread, setShowMobileThread] = useState(initial.some(channel => channel.id === initialChannel && !channel.archived));
  const [stopped, setStopped] = useState<number | null>(null);
  const [muteError, setMuteError] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);
  const [settings, setSettings] = useState(initialManage);
  const [sheet, setSheet] = useState<ChatChannelSetting>();
  const [confirm, setConfirm] = useState<{ id: string; kind: "archive" | "delete" }>();
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState("");
  const draftKey = `harvest-chat-drafts:${me}:${slug}`;
  const retryKey = `${draftKey}:retries`;
  // Drafts survive a reload of the tab (sessionStorage, this tab only). No message pane renders during hydration, so reading here is safe.
  const [drafts, setDrafts] = useState<Record<string, ChatDraft>>(() => {
    try {
      if (typeof window === "undefined") return {};
      const saved = Object.entries(JSON.parse(sessionStorage.getItem(draftKey) ?? "{}") as Record<string, Partial<ChatDraft>>);
      return Object.fromEntries(saved.filter(([, draft]) => typeof draft?.text === "string" && Array.isArray(draft.mentions)) as [string, ChatDraft][]);
    } catch { return {}; }
  });
  const draftRef = useRef(drafts);
  const [retryIds] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(retryKey) ?? "{}") as Record<string, { request: string; id: string }>;
      return new Map(Object.entries(saved).filter(([, value]) => typeof value?.request === "string" && typeof value?.id === "string"));
    } catch { return new Map<string, { request: string; id: string }>(); }
  });
  useEffect(() => {
    try { sessionStorage.removeItem(`harvest-chat-drafts:${slug}`); } catch { /* Ignore blocked storage. */ }
  }, [slug]);
  function saveDraft(channel: string, draft: ChatDraft) {
    const next = { ...draftRef.current };
    if (draft.text) next[channel] = draft;
    else delete next[channel];
    draftRef.current = next;
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* Ignore blocked storage. */ }
    setDrafts(next);
  }
  function storeRetry(key: string, entry?: { request: string; id: string }) {
    if (entry) retryIds.set(key, entry);
    else retryIds.delete(key);
    try { sessionStorage.setItem(retryKey, JSON.stringify(Object.fromEntries(retryIds))); } catch { /* Ignore blocked storage. */ }
  }
  const tag = useRef<string | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const paneHeading = useRef<HTMLHeadingElement>(null);
  const nameButton = useRef<HTMLButtonElement>(null);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const online = useOnline();

  const refreshRail = usePolling({
    resource: base,
    mode: "rail",
    poll: async signal => {
      const response = await heldPoll(`${base}/state`, { signal, cache: "no-store", headers: tag.current ? { "If-None-Match": tag.current } : undefined });
      if (response.ok) {
        const result: { channels: ChatChannel[]; dm?: { unreadConversations: number } } = await response.json();
        if (!signal.aborted) {
          tag.current = response.headers.get("ETag");
          setChannels(result.channels);
          setDmUnread(result.dm?.unreadConversations ?? 0);
        }
      }
      return response;
    },
    onStop: setStopped,
  });
  useSignedInAgain(refreshRail);

  const focused = useWindowFocused();
  const ordered = channels.filter(channel => !channel.archived).sort((a, b) => Number(a.mute === "all") - Number(b.mute === "all") || a.position - b.position || a.id.localeCompare(b.id));
  const channel = selected ? ordered.find(item => item.id === selected) : ordered[0];
  const channelId = channel?.id;

  // A link to another channel arriving while the chat is open.
  const [linked, setLinked] = useState(initialChannel);
  if (initialChannel !== linked) {
    setLinked(initialChannel);
    if (initialChannel && initialChannel !== selected) { setSelected(initialChannel); setShowMobileThread(true); }
  }

  // On a phone the open channel is in the address, so a reload returns to it (and to the half-typed message), and Back goes to the list once.
  const openChannel = showMobileThread ? channelId : undefined;
  // Before the Back layer below makes its history entry: the entry underneath must be the list.
  useEffect(() => { if (onPhone()) writeChannel(undefined); }, []);
  useBackLayer({ open: !!openChannel, onOpenChange: open => { if (!open) backToChannels(); }, backCloses: onPhone });
  useEffect(() => { if (onPhone()) writeChannel(openChannel); }, [openChannel]);

  function select(id: string) {
    setSelected(id);
    setShowMobileThread(true);
    setInfoOpen(false);
    setMuteError("");
    if (!desktop) requestAnimationFrame(() => paneHeading.current?.focus());
  }

  function backToChannels() {
    setShowMobileThread(false);
    requestAnimationFrame(() => listHeading.current?.focus());
  }

  async function mute(value: typeof channelMutes[number], id: string) {
    setMuteError("");
    try {
      const response = await fetch(`${base}/channels/${id}/mute`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mute: value }),
      });
      if (!response.ok) throw new Error();
      setChannels(list => list.map(item => item.id === id ? { ...item, mute: value } : item));
      refreshRail();
    } catch {
      setMuteError(t("actionFailed"));
    }
  }

  const forget = (id: string) => {
    if (selected === id || channel?.id === id) { setSelected(undefined); setShowMobileThread(false); }
  };
  const refreshAfterAdmin = () => { tag.current = null; refreshRail(); };

  /** The latest stored settings (including invite lists); other hosts may have changed them since the page loaded. */
  async function latestSettings() {
    const response = await chatChannelCall(base, "/settings", "GET");
    if (!response.ok) { setAdminError(t(response.key)); return null; }
    const list = response.result.channels;
    setSettings(list);
    return list;
  }

  function saved(entry: ChatChannelSetting) {
    setSettings(list => [...(list ?? []).filter(item => item.id !== entry.id), entry]);
    setChannels(list => [...list.filter(item => item.id !== entry.id), fromSetting(entry, list.find(item => item.id === entry.id))]);
    setSheet(undefined);
    if (entry.archived) forget(entry.id);
    refreshAfterAdmin();
  }

  async function edit(id: string) {
    if (adminBusy) return;
    setAdminBusy(true);
    setAdminError("");
    try {
      const target = (await latestSettings())?.find(item => item.id === id);
      if (target) setSheet(target);
      else if (settings) setAdminError(t("actionFailed"));
    } finally { setAdminBusy(false); }
  }

  async function move(id: string, direction: -1 | 1) {
    if (adminBusy || !settings) return;
    setAdminBusy(true);
    setAdminError("");
    try {
      const ids = inOrder(settings).map(item => item.id), at = ids.indexOf(id), other = at + direction;
      if (!ids[other]) return;
      [ids[at], ids[other]] = [ids[other], ids[at]];
      const response = await chatChannelCall(base, "/channels/reorder", "PUT", { ids });
      if (!response.ok) { setAdminError(t(response.key)); return; }
      const position = (channelId: string) => ids.indexOf(channelId) + 1;
      setSettings(list => list?.map(item => ids.includes(item.id) ? { ...item, position: position(item.id) } : item));
      setChannels(list => list.map(item => ids.includes(item.id) ? { ...item, position: position(item.id) } : item));
      refreshAfterAdmin();
    } finally { setAdminBusy(false); }
  }

  async function confirmed(): Promise<string | void> {
    if (!confirm) return;
    const { id, kind } = confirm;
    setAdminError("");
    let result;
    if (kind === "delete") result = await chatChannelCall(base, `/channels/${id}`, "DELETE");
    else {
      const target = (await latestSettings())?.find(item => item.id === id);
      if (!target) return t("actionFailed");
      const { id: channelId, userIds, ...entry } = target;
      if (channelId !== id || !Array.isArray(userIds)) return t("actionFailed");
      const body = channelInput.safeParse({ ...entry, archived: true });
      if (!body.success) return t("actionFailed");
      result = await chatChannelCall(base, `/channels/${id}`, "PUT", body.data);
    }
    if (!result.ok) return t(result.key);
    setSettings(list => list?.filter(item => item.id !== id));
    setChannels(list => list.filter(item => item.id !== id));
    forget(id);
    refreshAfterAdmin();
  }

  const manage: ChannelManage | undefined = settings && {
    busy: adminBusy, canCreate: inOrder(settings).length < 30, order: inOrder(settings).map(item => item.id),
    onNew: () => { setAdminError(""); setSheet(newChannel(Math.max(0, ...settings.map(item => item.position)) + 1)); },
    onEdit: id => void edit(id), onMove: (id, direction) => void move(id, direction),
    onArchive: id => setConfirm({ id, kind: "archive" }), onDelete: id => setConfirm({ id, kind: "delete" }),
  };

  if (stopped) return <Alert className="m-3 w-auto"><AlertDescription>{t(stopped === 401 ? "signIn" : "unavailable")}</AlertDescription></Alert>;
  async function markAllRead() {
    await Promise.all(ordered.filter(item => item.unread > 0).map(item => fetch(`${base}/channels/${item.id}/read`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ upTo: item.latestRev }) }).catch(() => null)));
    tag.current = null; refreshRail();
  }
  const list = <ChannelList channels={ordered} unreadOnly={unreadOnly} onUnreadOnly={setUnreadOnly} current={desktop || (showMobileThread && channel) ? channelId : undefined} onSelect={select} manage={manage} />;
  const mutedChannel = <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon" className="size-11" aria-label={t("muteChannel")}><Volume2 aria-hidden="true" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuRadioGroup value={channel?.mute} onValueChange={value => { if (channelId) void mute(value as typeof channelMutes[number], channelId); }}>
        {channelMutes.map(option => <DropdownMenuRadioItem className="min-h-11" key={option} value={option}>{t(`mutes.${option}`)}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;

  const channelName = confirm && channels.find(item => item.id === confirm.id)?.name;
  const newButton = manage && <Button variant="outline" size="icon" className="size-11 shrink-0 rounded-full" disabled={manage.busy || !manage.canCreate} onClick={manage.onNew} aria-label={t("newChannel")}><Plus aria-hidden="true" /></Button>;
  // Phones (Eden 30): the channel list sits under the community header with the dock (`data-community-chrome`); an open channel is full screen, with its
  // own back button. The list beside the conversation starts at lg.
  const thread = showMobileThread && !!channel;
  // Founder mockup (docs/design/communities-phone): the community header and bar stay in an open channel too; the composer floats above the bar.
  return <div data-community-chrome="" className="cp flex h-[calc(100dvh-4.125rem-env(safe-area-inset-top))] min-h-64 min-w-0 overflow-hidden bg-background max-lg:bg-[var(--cp-bg)] lg:h-[calc(100dvh-4.5rem-20px-env(safe-area-inset-top))]">
    <section className={cn("min-h-0 w-full min-w-0 flex-col lg:flex lg:w-96 lg:shrink-0 lg:border-r", thread ? "hidden" : "flex")}>
      <div className="flex min-h-16 shrink-0 items-center gap-2 px-4 max-lg:sr-only">
        <h2 ref={listHeading} tabIndex={-1} className="min-w-0 flex-1 truncate text-lg font-semibold outline-none">{t("channels")}</h2>
        <div className="max-lg:hidden">{newButton}</div>
      </div>
      <div className="hidden lg:block"><ChatViewTabs slug={slug} current="channels" unreadMessages={dmUnread} /></div>
      {adminError && !sheet && <Alert role="alert" variant="destructive" className="mx-4 mb-2 w-auto"><AlertDescription>{adminError}</AlertDescription></Alert>}
      <PhoneChannels channels={ordered} previews={previews} onSelect={select} onMarkAllRead={() => void markAllRead()} manage={manage} />
      <div className="flex min-h-0 flex-1 flex-col max-lg:hidden">{ordered.length || manage ? list : <p className="px-4 pt-4 text-sm text-muted-foreground">{t("noChannels")}</p>}</div>
      {manage && !thread && <DockCreate label={t("newChannel")} disabled={manage.busy || !manage.canCreate} onClick={manage.onNew} data-chat-new=""><Plus aria-hidden="true" /></DockCreate>}
    </section>
    <section className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex", thread ? "flex" : "hidden")} data-cp-room="">
      {channel && <ChatHeader channel={channel} onBack={backToChannels} backHidden="lg:hidden" onInfo={() => setInfoOpen(true)} headingRef={paneHeading} nameRef={nameButton}
        subtitle={channel.accessMode === "all" ? t("memberCount", { count: memberCount }) : channel.description ?? undefined} phoneSubtitle={tPhone("channelSubtitle")}
        listToggle={null}>
      {/* Phones (founder mockup): one members button opens the channel sheet, which holds mute, edit, archive and delete. */}
      <Button variant="outline" size="icon" className="size-11 lg:hidden" aria-label={t("channelInfo")} data-cp-members="" onClick={() => setInfoOpen(true)}><Users aria-hidden="true" /></Button>
      <div className="flex items-center gap-1 max-lg:hidden">{mutedChannel}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11" aria-label={t("channelMenu")}><MoreVertical aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem className="min-h-11" onSelect={() => setInfoOpen(true)}>{t("channelInfo")}</DropdownMenuItem>
            {manage && <>
              <DropdownMenuItem className="min-h-11" disabled={adminBusy} onSelect={() => void edit(channel.id)}>{t("editChannel")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" disabled={adminBusy} onSelect={() => manage.onArchive(channel.id)}>{t("archive")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" variant="destructive" disabled={adminBusy} onSelect={() => manage.onDelete(channel.id)}>{t("deleteChannel")}</DropdownMenuItem>
            </>}
          </DropdownMenuContent>
        </DropdownMenu></div>
      </ChatHeader>}
      {!online && <Alert className="m-2 w-auto"><AlertDescription>{t("offline")}</AlertDescription></Alert>}
      {muteError && <Alert role="alert" variant="destructive" className="m-2 w-auto"><AlertDescription>{muteError}</AlertDescription></Alert>}
      {channel && (desktop || showMobileThread) ? <MessagePane key={channel.id} channel={channel} slug={slug} me={me} online={online} focused={focused} access={access}
        members={members} memberCount={memberCount} hidden={hidden} draft={drafts[channel.id] ?? emptyChatDraft} retryIds={retryIds} storeRetry={storeRetry}
        setDraft={draft => saveDraft(channel.id, draft)} onRead={refreshRail}
        info={{ open: infoOpen, onOpenChange: setInfoOpen, returnFocus: nameButton, setting: settings?.find(item => item.id === channel.id), onMute: value => void mute(value, channel.id),
          onEdit: manage ? () => { setInfoOpen(false); void edit(channel.id); } : undefined,
          onArchive: manage ? () => { setInfoOpen(false); manage.onArchive(channel.id); } : undefined, onDelete: manage ? () => { setInfoOpen(false); manage.onDelete(channel.id); } : undefined }} />
        : !channel && <p className="p-4 text-sm text-muted-foreground">{t(selected ? "unavailable" : "noChannels")}</p>}
    </section>
    {sheet && settings && <ChannelSheet key={sheet.id || "new"} base={base} channel={sheet} members={members} open
      onOpenChange={open => { if (!open) setSheet(undefined); }} onSaved={entry => { saved(entry); if (!sheet.id && !entry.archived) select(entry.id); }} />}
    <ConfirmDialog open={!!confirm} onOpenChange={open => { if (!open) setConfirm(undefined); }} tone="destructive"
      title={t(confirm?.kind === "delete" ? "deleteChannel" : "archive")}
      description={channelName ? t(confirm?.kind === "delete" ? "deleteChannelDescription" : "archiveChannelDescription", { name: channelName }) : undefined}
      cancelLabel={t("cancel")} confirmLabel={t(confirm?.kind === "delete" ? "deleteChannel" : "archive")} onConfirm={confirmed} />
  </div>;
}
