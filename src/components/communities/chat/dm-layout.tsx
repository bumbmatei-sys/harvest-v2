/** Layout and behaviour modelled on bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): app/(auth)/chats/components/chats-view.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";

import { heldPoll } from "@/lib/session-held";
import { useSignedInAgain } from "@/hooks/use-signed-in-again";
import { LeaveGuard } from "@/components/leave-guard";
import { DockCreate } from "@/components/communities/phone/dock-create";

import { useEffect, useRef, useState } from "react";
import { Archive, ArrowLeft, MoreVertical, Plus, Users, Volume2, VolumeX } from "lucide-react";
import { PhoneSheet, Row } from "@/components/communities/phone/ui";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePolling } from "@/hooks/use-polling";
import { dmName, dmUnreadTotal, sortDmList, type DmConversation, type DmList as DmListData, type DmPerson } from "@/lib/dm-view";
import type { DirectoryMember } from "@/server/community-forum";
import type { HiddenChatMember } from "@/server/community-chat";
import { cn } from "@/lib/utils";
import { emptyChatDraft, type ChatDraft } from "./chat-composer";
import { ChatHeader } from "./chat-header";
import { ChatViewTabs } from "./chat-view-tabs";
import { chatRequest, useOnline, useWindowFocused } from "./message-list";
import { DmList } from "./dm-list";
import { PhoneDmList } from "./phone-dms";
import DmNewMessageDialog from "./dm-new-message-dialog";
import { DmPeople, type DmPeoplePerson } from "./dm-people";
import { DmPane } from "./dm-pane";
import { MemberProfileSheet, type ProfilePerson } from "./member-profile-sheet";
import { MessagesSegments, SupportHostMenu, SupportList, supportConversation, useSupport, type SupportThread } from "./support-view";

/** Private messages inside the chat area: the conversation list beside the open conversation (one pane at a time on phones). */
export function DmLayout({ slug, me, initial, initialConversation, members, hidden = [], host, archived = false }: {
  slug: string;
  me: string;
  initial: DmListData;
  initialConversation?: string;
  /** The community is archived: conversations are read-only. */
  archived?: boolean;
  members: DirectoryMember[];
  hidden?: HiddenChatMember[];
  /** Owners and admins can always start a conversation; members only while the community allows it. */
  host: boolean;
}) {
  const t = useTranslations("CommunityDm"), tArchive = useTranslations("CommunityArchive");
  const base = `/api/communities/${slug}/chat/dms`;
  const [data, setData] = useState(initial);
  const [selected, setSelected] = useState(initialConversation);
  const [showMobilePane, setShowMobilePane] = useState(!!initialConversation);
  const [stopped, setStopped] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState<DmPerson>();
  const [profile, setProfile] = useState<ProfilePerson>();
  const [profileMessage, setProfileMessage] = useState(false), [dmSheet, setDmSheet] = useState(false);
  const [people, setPeople] = useState<DmPerson[]>([]);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, ChatDraft>>({});
  const listHeading = useRef<HTMLHeadingElement>(null);
  const paneHeading = useRef<HTMLHeadingElement>(null);
  const nameButton = useRef<HTMLButtonElement>(null);
  const desktop = useMediaQuery("(min-width: 1024px)");
  // M20 (Eden 23/42): Chats and Support. Members have one support conversation with the hosts; hosts have the support inbox.
  const support = useSupport(slug), tSupport = useTranslations("CommunitySupport"), tPhone = useTranslations("CommunityPhone.messages"), tPhoneRoot = useTranslations("CommunityPhone");
  const [view, setView] = useState<"chats" | "support">("chats"), [supportId, setSupportId] = useState<string>();
  const supportThread: SupportThread | undefined = support.threads.find(row => row.id === supportId) ?? (support.mine?.id === supportId ? support.mine ?? undefined : undefined);
  const directory = members;
  const hosts = members.filter(member => member.role === "owner" || member.role === "admin").map(member => ({ userId: member.userId, name: member.name }));
  const supportTitle = supportThread ? support.host ? directory.find(entry => entry.userId === supportThread.memberId)?.name || t("formerMember") : tSupport("title") : "";
  // Inside the community shell with the phone dock (PR #535), the list shows under the community header; elsewhere it keeps its own full-screen header.
  const root = useRef<HTMLDivElement>(null), [dock, setDock] = useState(false);
  useEffect(() => setDock(!!root.current?.closest("[data-community-dock]")), []);
  const online = useOnline();
  const focused = useWindowFocused();
  const unreadMessages = dmUnreadTotal(data.items);
  const sorted = sortDmList(data.items);
  const conversation = selected ? sorted.find(item => item.id === selected) : undefined;
  const blockedIds = new Set(data.blockedUserIds);
  // Only owners and admins may always start; the community setting decides for everyone else. Neither depends on the other person.
  const canStart = !archived && (host || data.policy === "members");
  // Phones (Harvest Mobile M13, Eden 23): People you can message, from the same people search the new message screen uses. Desktop does not ask.
  useEffect(() => {
    if (desktop || !canStart) return;
    const controller = new AbortController();
    fetch(`${base}/people?q=`, { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() as Promise<{ items: DmPerson[] }> : { items: [] })
      .then(result => setPeople(result.items))
      .catch(() => {});
    return () => controller.abort();
  }, [base, canStart, desktop]);
  const talking = new Set(data.items.map(item => item.otherId).filter(Boolean));
  const suggested: DmPeoplePerson[] = people.filter(person => person.id !== me && !talking.has(person.id) && !blockedIds.has(person.id)).slice(0, 5)
    .map(person => ({ ...person, role: members.find(member => member.userId === person.id)?.role }));
  const compose = (person?: DmPerson) => { setComposeTo(person); setComposeOpen(true); };
  const peopleList = canStart && !desktop && <DmPeople people={suggested} onSayHi={person => compose({ id: person.id, name: person.name })} onEveryone={() => compose()}
    onProfile={person => { const member = members.find(entry => entry.userId === person.id); setProfileMessage(true); setProfile({ userId: person.id, name: person.name, role: person.role, joinedAt: member?.joinedAt }); }} />;

  async function loadList(signal?: AbortSignal) {
    const response = await heldPoll(base, { signal, cache: "no-store" });
    if (response.ok) {
      const result: DmListData & { outcome: string } = await response.json();
      if (!signal?.aborted && result.outcome === "ok") setData(result);
    }
    return response;
  }
  const refreshList = usePolling({ resource: base, mode: "rail", poll: signal => loadList(signal), onStop: setStopped });
  useSignedInAgain(refreshList);

  function select(id: string) {
    setSelected(id);
    setShowMobilePane(true);
    setError("");
    if (!desktop) requestAnimationFrame(() => paneHeading.current?.focus());
  }
  function selectSupport(thread: SupportThread) {
    setSupportId(thread.id);
    setShowMobilePane(true);
    if (!desktop) requestAnimationFrame(() => paneHeading.current?.focus());
  }
  function backToList() {
    setShowMobilePane(false);
    requestAnimationFrame(() => listHeading.current?.focus());
  }

  async function act(path: string, method: string, body: unknown, apply?: (list: DmListData) => DmListData) {
    setError("");
    try {
      const response = await chatRequest(`${base}${path}`, method, body);
      if (!response.ok) { setError(t("actionFailed")); return false; }
      if (apply) setData(apply);
      await loadList();
      return true;
    } catch { setError(t("actionFailed")); return false; }
  }
  const mute = (item: DmConversation, muted: boolean) => void act(`/${item.id}/mute`, "POST", { muted },
    list => ({ ...list, items: list.items.map(row => row.id === item.id ? { ...row, muted } : row) }));
  const hide = async (item: DmConversation) => {
    if (await act(`/${item.id}/hide`, "POST", { hidden: true }, list => ({ ...list, items: list.items.filter(row => row.id !== item.id) })) && selected === item.id) {
      setSelected(undefined);
      setShowMobilePane(false);
    }
  };
  const unblock = (item: DmConversation) => void act(`/${item.id}/unblock`, "POST", {},
    list => ({ ...list, blockedUserIds: list.blockedUserIds.filter(id => id !== item.otherId) }));

  if (stopped) return <Alert className="m-3 w-auto"><AlertDescription>{t(stopped === 401 ? "signIn" : "notAvailable")}</AlertDescription></Alert>;

  const name = conversation ? dmName(conversation, t("formerMember")) : "";
  const person = conversation?.otherId ? members.find(entry => entry.userId === conversation.otherId) : undefined;
  const partnerRole = person?.role ?? (conversation?.otherId ? hidden.find(entry => entry.userId === conversation.otherId)?.role : undefined);
  const blocked = !!conversation?.otherId && blockedIds.has(conversation.otherId);
  const newButton = canStart && <Button variant="outline" size="icon" className="size-11 shrink-0 rounded-full" onClick={() => compose()} aria-label={t("newMessage")}><Plus aria-hidden="true" /></Button>;
  // Phones (Eden 23): with the community shell's dock (`data-community-dock`, PR #535) the conversation list sits under the community header with the dock
  // (`data-community-chrome`), its own back row and tabs give way to them and the round + button above the dock starts a message; an open conversation is
  // full screen. Without that shell the list keeps its own full-screen header. The list beside the conversation starts at lg, as the channel list's.
  const chrome = dock;
  const unsent = Object.values(drafts).some((draft) => draft.text.trim());
  return <div ref={root} data-community-chrome="" data-density="compact"
    className="cp flex h-[calc(100dvh-4.125rem-env(safe-area-inset-top))] min-h-64 min-w-0 overflow-hidden bg-background max-lg:bg-[var(--cp-bg)] lg:h-[calc(100dvh-4.5rem-20px-env(safe-area-inset-top))]">
    <LeaveGuard dirty={unsent} />
    <section className={cn("min-h-0 w-full min-w-0 flex-col border-r lg:flex lg:w-96 lg:shrink-0", showMobilePane ? "hidden" : "flex")}>
      <div className={cn("flex min-h-16 shrink-0 items-center gap-2 px-4", chrome && "max-lg:sr-only")}>
        <Button asChild variant="ghost" size="icon" className={cn("-ms-2 size-11 lg:hidden", chrome && "hidden")}><Link href={`/communities/${slug}`} prefetch={false} aria-label={t("backToCommunity")}><ArrowLeft aria-hidden="true" /></Link></Button>
        <h2 ref={listHeading} tabIndex={-1} className="min-w-0 flex-1 truncate text-lg font-semibold outline-none">{t("messages")}</h2>
        <div className={cn(chrome && "max-lg:hidden")}>{newButton}</div>
      </div>
      <div className={cn(chrome && "max-lg:hidden")}><ChatViewTabs slug={slug} current="messages" unreadMessages={unreadMessages} /></div>
      {support.available && <div className="max-lg:hidden"><MessagesSegments value={view} onChange={setView} supportUnread={support.unread} /></div>}
      {archived && <Alert className="mx-4 mt-3 mb-1 w-auto" data-community-archived=""><Archive aria-hidden="true" /><AlertDescription>{tArchive("memberNotice")}</AlertDescription></Alert>}
      {/* Phones: beside the community's dock; not while a conversation fills the screen. */}
      {canStart && !showMobilePane && view !== "support" && <DockCreate label={t("newMessage")} onClick={() => compose()} data-dm-new=""><Plus aria-hidden="true" /></DockCreate>}
      {error && !conversation && <Alert role="alert" variant="destructive" className="mx-4 mb-2 w-auto"><AlertDescription>{error}</AlertDescription></Alert>}
      {view === "support" && support.available ? <>
        {/* Phones: Support is a row of the Messages list (founder mockup); hosts reach their inbox from it and return with this row. */}
        <button type="button" className="cp cp-btn cp-link lg:hidden" style={{ justifyContent: "flex-start", padding: "0 16px" }} onClick={() => setView("chats")}>{tPhone("backToMessages")}</button>
        <SupportList support={support} current={supportId} people={directory} me={me} onSelect={selectSupport} /></>
        : <>
          <PhoneDmList chats={sorted} current={conversation?.id} blockedIds={blockedIds} onSelect={select} canStart={canStart}
            support={support.available ? { title: tPhone("support"), line: support.host ? tPhone("supportHost", { count: support.unread }) : support.mine ? tSupport(support.mine.status === "closed" ? "closedShort" : "withHosts") : tSupport("memberEmpty"), unread: support.unread, openLabel: tSupport("open"),
              onOpen: () => { setView("support"); if (!support.host && support.mine) selectSupport(support.mine); } } : undefined}>{peopleList}</PhoneDmList>
          <div className="flex min-h-0 flex-1 flex-col max-lg:hidden">{sorted.length ? <DmList chats={sorted} current={conversation?.id} blockedIds={blockedIds} onSelect={select} actions={{ onMute: mute, onHide: item => void hide(item) }} />
            : <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><p className="px-6 pt-2 text-sm text-muted-foreground">{t(canStart ? "none" : "noneOff")}</p></div>}</div>
        </>}
    </section>
    <section className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex", showMobilePane ? "flex" : "hidden")} data-cp-room="">
      {view === "support" && supportThread ? <>
        <ChatHeader person={supportTitle} backLabel={t("backToMessages")} onBack={() => { if (!support.host) setView("chats"); backToList(); }} headingRef={paneHeading} nameRef={nameButton} listToggle={null} backHidden="lg:hidden"
          subtitle={supportThread.status === "closed" ? tSupport("closedShort") : support.host ? (supportThread.assignedTo ? tSupport(supportThread.assignedTo === me ? "assignedToYou" : "assignedTo", { name: directory.find(entry => entry.userId === supportThread.assignedTo)?.name || t("formerMember") }) : tSupport("unassigned")) : undefined}
          onInfo={() => { if (!support.host) return; const member = members.find(entry => entry.userId === supportThread.memberId); setProfileMessage(false); setProfile({ name: supportTitle, role: member?.role, joinedAt: member?.joinedAt }); }}>
          {support.host && <SupportHostMenu thread={supportThread} me={me} hosts={hosts} onUpdate={change => void support.update(supportThread.id, change)} />}
        </ChatHeader>
        {!online && <Alert className="m-2 w-auto"><AlertDescription>{t("offline")}</AlertDescription></Alert>}
        {support.error && <Alert role="alert" variant="destructive" className="m-2 w-auto"><AlertDescription>{tSupport("failed")}</AlertDescription></Alert>}
        <DmPane key={`support:${supportThread.id}`} slug={slug} me={me} conversation={supportConversation(supportThread, supportTitle)} policy="members" blocked={false} online={online} focused={focused}
          draft={drafts[supportThread.id] ?? emptyChatDraft} setDraft={draft => setDrafts(current => ({ ...current, [supportThread.id]: draft }))}
          onRead={support.refresh} onUnblock={() => {}}
          support={{ closed: tSupport("closed"), authorName: id => id === supportThread.memberId && support.host ? supportTitle : directory.find(entry => entry.userId === id)?.name || tSupport(support.host ? "formerMember" : "host") }} />
      </> : view === "chats" && conversation ? <>
        <ChatHeader person={name} phoneSubtitle={tPhone("directSubtitle")} backLabel={t("backToMessages")} onBack={backToList} onInfo={() => { setProfileMessage(false); setProfile({ name, role: partnerRole, joinedAt: person?.joinedAt }); }}
          headingRef={paneHeading} nameRef={nameButton} listToggle={null} backHidden="lg:hidden">
          {/* Phones (founder mockup): one person button opens a sheet with the profile, mute, hide and block. */}
          <Button variant="outline" size="icon" className="size-11 lg:hidden" aria-label={t("conversationMenu")} data-cp-members="" onClick={() => setDmSheet(true)}><Users aria-hidden="true" /></Button>
          <div className="flex items-center gap-1 max-lg:hidden">
          <Button variant="ghost" size="icon" className="size-11" aria-pressed={conversation.muted} aria-label={t(conversation.muted ? "unmute" : "mute")}
            onClick={() => mute(conversation, !conversation.muted)}>{conversation.muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11" aria-label={t("conversationMenu")}><MoreVertical aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="min-h-11" onSelect={() => { setProfileMessage(false); setProfile({ name, role: partnerRole, joinedAt: person?.joinedAt }); }}>{t("viewProfile")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => void hide(conversation)}>{t("hide")}</DropdownMenuItem>
              {conversation.otherId && (blocked
                ? <DropdownMenuItem className="min-h-11" onSelect={() => unblock(conversation)}>{t("unblock")}</DropdownMenuItem>
                : <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => setConfirmBlock(true)}>{t("block")}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu></div>
        </ChatHeader>
        <PhoneSheet open={dmSheet} onOpenChange={setDmSheet} title={name} closeLabel={tPhoneRoot("close")}>
          <Row icon="people" title={t("viewProfile")} onClick={() => { setDmSheet(false); setProfileMessage(false); setProfile({ name, role: partnerRole, joinedAt: person?.joinedAt }); }} />
          <Row icon="bell" title={t(conversation.muted ? "unmute" : "mute")} onClick={() => { setDmSheet(false); mute(conversation, !conversation.muted); }} />
          <Row icon="close" title={t("hide")} onClick={() => { setDmSheet(false); void hide(conversation); }} />
          {conversation.otherId && (blocked
            ? <Row icon="shield" title={t("unblock")} onClick={() => { setDmSheet(false); unblock(conversation); }} />
            : <Row icon="shield" title={t("block")} onClick={() => { setDmSheet(false); setConfirmBlock(true); }} />)}
        </PhoneSheet>
        {!online && <Alert className="m-2 w-auto"><AlertDescription>{t("offline")}</AlertDescription></Alert>}
        {error && <Alert role="alert" variant="destructive" className="m-2 w-auto"><AlertDescription>{error}</AlertDescription></Alert>}
        <DmPane key={conversation.id} slug={slug} me={me} conversation={archived ? { ...conversation, canSend: false } : conversation} archived={archived} policy={data.policy} blocked={blocked} online={online} focused={focused}
          draft={drafts[conversation.id] ?? emptyChatDraft} setDraft={draft => setDrafts(current => ({ ...current, [conversation.id]: draft }))}
          onRead={refreshList} onUnblock={() => unblock(conversation)}
          afterReport={conversation.otherId && !blocked ? close => <Button variant="outline" className="min-h-11" onClick={() => { close(); setConfirmBlock(true); }}>{t("blockThisPerson")}</Button> : undefined} />
      </> : <div className="flex flex-1 items-center justify-center p-6">
        <p role="status" className="text-center text-sm text-muted-foreground">{view === "support" ? tSupport(support.host ? "pick" : "pickMember") : t(selected ? "notAvailable" : "pick")}</p></div>}
    </section>
    <DmNewMessageDialog key={composeTo?.id ?? "anyone"} open={composeOpen} onOpenChange={setComposeOpen} slug={slug} person={composeTo}
      onStarted={id => { void loadList().then(() => select(id)); }} />
    <MemberProfileSheet person={profile} onClose={() => setProfile(undefined)} returnFocus={profileMessage ? undefined : nameButton} message={profileMessage ? { slug, me } : undefined} />
    <ConfirmDialog open={confirmBlock} onOpenChange={setConfirmBlock} tone="destructive" title={t("blockTitle", { name })} description={t("blockDescription")}
      cancelLabel={t("cancel")} confirmLabel={t("block")}
      onConfirm={async () => { if (conversation && !await act(`/${conversation.id}/block`, "POST", {}, list => ({ ...list, blockedUserIds: [...new Set([...list.blockedUserIds, conversation.otherId ?? ""])].filter(Boolean) }))) return t("actionFailed"); }} />
  </div>;
}
