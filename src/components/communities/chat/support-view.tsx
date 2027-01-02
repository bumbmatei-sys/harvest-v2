/** Harvest-owned composition, no kit code: the chat-app row (ChatListRow, derived from bumbmatei-sys/chat-app chat-list-item.tsx), the shared Badge, Button, product-list5's ChipRow (compact density) and DropdownMenu (dropdown-menu3, approved 2026-12-03), and the segmented control of ChatViewTabs. Eden 23/42 design; M20, founder approval of the mobile kit lists 11 Dec 2026. Notes: docs/ui-sources.md. */
"use client";

import { heldPoll } from "@/lib/session-held";
import { useSignedInAgain } from "@/hooks/use-signed-in-again";

import { useCallback, useEffect, useRef, useState } from "react";
import { LifeBuoy, MessageCircle, MoreVertical } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import UserAvatar from "@/components/user-avatar";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChipRow } from "@/components/discover/discover-chips";
import { PillRow } from "@/components/phone-nav/page-pills";
import { usePolling } from "@/hooks/use-polling";
import type { DmConversation } from "@/lib/dm-view";
import { chatRequest } from "./message-list";

export type SupportThread = { id: string; memberId: string; status: "open" | "closed"; assignedTo: string | null; lastMessageAt: string | null; createdAt: string; unread: number };
type Inbox = { status: "open" | "closed"; threads: SupportThread[]; hasMore: boolean };
export type SupportPerson = { userId: string; name: string; role?: string };

/**
 * M20 support threads for the Messages area (Eden 42). Members have one conversation with the community's hosts (`mine`); hosts (`canManage`) have an
 * inbox with Open and Closed, 50 at a time. The summary refreshes on the shared rail polling; the server decides who is a host on every request.
 */
export function useSupport(slug: string, openId?: string) {
  const base = `/api/communities/${slug}/chat/support`;
  const [mine, setMine] = useState<{ thread: SupportThread | null; canManage: boolean } | null>(null);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [status, setStatusState] = useState<"open" | "closed">("open");
  const [error, setError] = useState(false);
  // The open conversation as last seen: it stays open when the list on show no longer holds it (closed from "Open", reopened from "Closed").
  const [kept, setKept] = useState<SupportThread | null>(null);
  const openRef = useRef(openId);
  useEffect(() => { openRef.current = openId; }, [openId]);
  // Changes made from this screen: an answer asked for before one still shows the conversation as it was.
  const changes = useRef(0);
  // The tab last pressed: an answer for the other one, asked for again or late, no longer belongs on screen.
  const wanted = useRef<"open" | "closed">("open");
  // Rounds in a row in which neither whole list held the open conversation.
  const absent = useRef(0);
  const loadInbox = useCallback(async function load(which: "open" | "closed", after?: SupportThread, signal?: AbortSignal): Promise<Response | Awaited<ReturnType<typeof heldPoll>>> {
    const query = new URLSearchParams({ scope: "inbox", status: which, ...(after ? { beforeAt: after.lastMessageAt ?? after.createdAt, beforeId: after.id } : {}) });
    const asked = changes.current;
    const response = await heldPoll(`${base}?${query}`, { cache: "no-store", signal });
    if (!response.ok) return response;
    const result = await response.json() as { threads: SupportThread[]; hasMore: boolean };
    if (which !== wanted.current) return response;
    // A change was made while this was on its way: the answer is from before it, so ask again.
    if (asked !== changes.current) return signal?.aborted ? response : load(which, after, signal);
    // The open conversation is not in this list: its current state is in the other one.
    const open = openRef.current;
    if (!after && open && !result.threads.some(row => row.id === open)) {
      const other = await heldPoll(`${base}?${new URLSearchParams({ scope: "inbox", status: which === "open" ? "closed" : "open" })}`, { cache: "no-store", signal });
      const rest = other.ok ? await other.json() as { threads: SupportThread[]; hasMore: boolean } : undefined;
      const found = rest?.threads.find(row => row.id === open);
      if (asked === changes.current && !signal?.aborted) {
        // Gone from both whole lists, twice running (one change of state can fall between the two reads): it was deleted.
        absent.current = rest && !found && !rest.hasMore && !result.hasMore ? absent.current + 1 : 0;
        if (found) setKept(found);
        else if (absent.current > 1) setKept(current => current?.id === open ? null : current);
      }
    } else if (!after) absent.current = 0;
    if (!signal?.aborted) setInbox(current => ({ status: which, hasMore: result.hasMore,
      threads: after && current?.status === which ? [...current.threads, ...result.threads.filter(row => !current.threads.some(known => known.id === row.id))] : result.threads }));
    return response;
  }, [base]);
  const poll = async (signal: AbortSignal) => {
    const response = await heldPoll(base, { cache: "no-store", signal });
    if (!response.ok) return response;
    const result = await response.json() as { thread: SupportThread | null; canManage: boolean };
    if (signal.aborted) return response;
    setMine(result);
    if (result.canManage) await loadInbox(status, undefined, signal);
    return response;
  };
  const refresh = usePolling({ resource: base, mode: "rail", poll, onStop: () => setMine(null) });
  useSignedInAgain(refresh);
  const setStatus = (next: "open" | "closed") => { wanted.current = next; setStatusState(next); setInbox(null); void loadInbox(next); };
  async function open() {
    setError(false);
    const response = await chatRequest(base, "POST").catch(() => null);
    const result = response?.ok ? await response.json() as { thread: SupportThread } : null;
    if (!result?.thread) { setError(true); return null; }
    setMine(current => ({ canManage: current?.canManage ?? false, thread: result.thread }));
    return result.thread;
  }
  async function update(id: string, change: { status?: "open" | "closed"; assignedTo?: string | null }) {
    setError(false);
    const response = await chatRequest(base, "PATCH", { action: "update", id, ...change }).catch(() => null);
    const result = response?.ok ? await response.json() as { thread: SupportThread } : null;
    if (!result?.thread) { setError(true); return false; }
    changes.current += 1;
    setInbox(current => current && { ...current, threads: current.threads.map(row => row.id === id ? result.thread : row) });
    if (openRef.current === id) setKept(result.thread);
    return true;
  }
  const threads = mine?.canManage ? inbox?.threads ?? [] : mine?.thread ? [mine.thread] : [];
  const listed = openId ? threads.find(row => row.id === openId) ?? (mine?.thread?.id === openId ? mine.thread : undefined) : undefined;
  if (listed && listed !== kept) setKept(listed);
  const opened = listed ?? (mine?.canManage && kept?.id === openId ? kept ?? undefined : undefined);
  const unread = mine?.canManage ? (inbox?.status === "open" ? inbox.threads.filter(row => row.unread > 0).length : 0) : mine?.thread?.unread ? 1 : 0;
  return { available: mine !== null, host: !!mine?.canManage, mine: mine?.thread ?? null, inbox, status, setStatus, threads, opened, unread, error, refresh, open, update,
    more: () => { const last = inbox?.threads.at(-1); if (last) void loadInbox(status, last); } };
}
export type Support = ReturnType<typeof useSupport>;

/**
 * The two views of the Messages list (Eden 23): Chats and Support as the phone's page pill row (PillRow, scroll-shadow11: the control surface with the
 * open view on the control selection fill and its inset ring, 34px pills in 44px tap areas; founder feedback on #551, "barely visible"). The support
 * unread count follows the label, as the community's pills show a badge.
 */
export function MessagesSegments({ value, onChange, supportUnread }: { value: "chats" | "support"; onChange: (value: "chats" | "support") => void; supportUnread: number }) {
  const t = useTranslations("CommunitySupport");
  const count = supportUnread > 99 ? t("many") : supportUnread;
  return <div className="shrink-0 px-4 pb-2" data-messages-segments="">
    <PillRow id="messages-views" label={t("views")} scroll={false} className="w-fit max-w-full" items={[
      { id: "chats", label: t("chats"), icon: MessageCircle, active: value === "chats", onSelect: () => onChange("chats") },
      { id: "support", label: supportUnread > 0 ? `${t("support")} ${count}` : t("support"), icon: LifeBuoy, active: value === "support", onSelect: () => onChange("support") },
    ]} />
  </div>;
}

/** The conversation shape the shared DmPane takes, for a support thread. */
export function supportConversation(thread: SupportThread, title: string): DmConversation {
  return { id: thread.id, latestRev: "0", lastMessageAt: thread.lastMessageAt, otherId: null, otherName: title, muted: false, canSend: thread.status === "open", unread: thread.unread };
}

/** Members: their one support conversation, or a button that opens it. Hosts: the inbox with Open and Closed and More. */
export function SupportList({ support, current, people, me, onSelect }: { support: Support; current?: string; people: SupportPerson[]; me: string; onSelect: (thread: SupportThread) => void }) {
  const t = useTranslations("CommunitySupport"), format = useFormatter();
  const nameOf = (id: string | null) => id && people.find(person => person.userId === id)?.name || t("formerMember");
  const row = (thread: SupportThread, name: string, line: string) => {
    const when = new Date(thread.lastMessageAt ?? thread.createdAt);
    return <ChatListRow key={thread.id} active={thread.id === current} onSelect={() => onSelect(thread)} buttonProps={{ "data-support-thread": thread.id }}
      avatar={support.host ? <UserAvatar name={name} className="size-12" /> : <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><LifeBuoy aria-hidden="true" className="size-5" /></span>}
      name={name} time={<time dateTime={when.toISOString()} className="shrink-0 text-xs text-muted-foreground">{format.dateTime(when, { dateStyle: "medium" })}</time>}
      preview={<span className="truncate text-start text-sm text-muted-foreground">{line}</span>}
      trailing={thread.unread > 0 && <Badge className="ms-auto min-w-5 shrink-0 justify-center rounded-full text-xs tabular-nums" aria-label={t("unreadMessages", { count: thread.unread })}>{thread.unread >= 100 ? t("many") : thread.unread}</Badge>} />;
  };
  if (!support.host) return <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-support-list="member">
    {support.mine ? <ul className="block min-w-0">{row(support.mine, t("title"), t(support.mine.status === "closed" ? "closedShort" : "withHosts"))}</ul>
      : <div className="flex flex-col items-start gap-3 px-6 pt-2">
        <p className="text-sm text-muted-foreground">{t("memberEmpty")}</p>
        <Button size="responsive" className="rounded-full" data-support-open="" onClick={async () => { const thread = await support.open(); if (thread) onSelect(thread); }}>{t("open")}</Button>
      </div>}
    {support.error && <p role="alert" className="px-6 pt-2 text-sm text-destructive">{t("failed")}</p>}
  </div>;
  const threads = support.inbox?.threads ?? [];
  return <div className="flex min-h-0 flex-1 flex-col" data-support-list="host">
    <div data-density="compact" className="shrink-0 pb-1"><ChipRow label={t("status")} labelHidden className="mx-0 px-4"
      chips={(["open", "closed"] as const).map(id => ({ id, label: t(id === "open" ? "openChip" : "closedChip"), active: support.status === id, onSelect: () => support.setStatus(id) }))} /></div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {!support.inbox ? <p role="status" className="px-6 pt-2 text-sm text-muted-foreground">{t("loading")}</p>
        : threads.length ? <ul className="block min-w-0 divide-y">{threads.map(thread => row(thread, nameOf(thread.memberId),
          thread.assignedTo ? t(thread.assignedTo === me ? "assignedToYou" : "assignedTo", { name: nameOf(thread.assignedTo) }) : t("unassigned")))}</ul>
        : <p className="px-6 pt-2 text-sm text-muted-foreground">{t(support.status === "open" ? "inboxEmpty" : "closedEmpty")}</p>}
      {support.inbox?.hasMore && <Button variant="ghost" size="responsive" className="ms-3 text-muted-foreground" onClick={support.more} data-support-more="">{t("more")}</Button>}
      {support.error && <p role="alert" className="px-6 pt-2 text-sm text-destructive">{t("failed")}</p>}
    </div>
  </div>;
}

/** Hosts: the open conversation's menu (assign to yourself or another host, clear the assignment, close or reopen). Block is never offered here. */
export function SupportHostMenu({ thread, me, hosts, onUpdate }: { thread: SupportThread; me: string; hosts: SupportPerson[]; onUpdate: (change: { status?: "open" | "closed"; assignedTo?: string | null }) => void }) {
  const t = useTranslations("CommunitySupport");
  const others = hosts.filter(host => host.userId !== me && host.userId !== thread.assignedTo && host.userId !== thread.memberId);
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-11" aria-label={t("menu")} data-support-menu=""><MoreVertical aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      {thread.assignedTo !== me && <DropdownMenuItem className="min-h-11" onSelect={() => onUpdate({ assignedTo: me })} data-support-assign-me="">{t("assignMe")}</DropdownMenuItem>}
      {others.length > 0 && <><DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("assignHost")}</DropdownMenuLabel>
        {others.map(host => <DropdownMenuItem key={host.userId} className="min-h-11" onSelect={() => onUpdate({ assignedTo: host.userId })}>{host.name}</DropdownMenuItem>)}</>}
      {thread.assignedTo && <DropdownMenuItem className="min-h-11" onSelect={() => onUpdate({ assignedTo: null })} data-support-unassign="">{t("unassign")}</DropdownMenuItem>}
      <DropdownMenuSeparator />
      {thread.status === "open"
        ? <DropdownMenuItem className="min-h-11" onSelect={() => onUpdate({ status: "closed" })} data-support-close="">{t("close")}</DropdownMenuItem>
        : <DropdownMenuItem className="min-h-11" onSelect={() => onUpdate({ status: "open" })} data-support-reopen="">{t("reopen")}</DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;
}
