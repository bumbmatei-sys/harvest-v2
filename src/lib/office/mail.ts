import { mailTimeLimit, timeLimit } from "../time-limit";
// Browser side of the Office routes for personal mail (docs/acceptance/office-server.md). Types mirror the route responses; nothing here validates: the server
// is the only authority. Mail content is fetched live, held in component state only and never written to browser storage.
export type Health = "healthy" | "unavailable" | "reconnect_needed";
export type OfficePlatform = "google" | "microsoft";
export type Capability = "available" | "unavailable" | "disabled";
export type OfficeConnection = {
  id: string; kind: "mail" | "calendar" | "files"; platform: OfficePlatform | null; health: Health; grants: number; noticeVersion: number | null;
  capabilities: Record<string, Capability>; send?: "available" | "disabled";
};
export type OfficeOverview = { notice: { key: string; version: number }; connections: OfficeConnection[] };
export type Marker = { ref: string; read: boolean; starred: boolean; contactId: string | null };
export type ThreadSummary = { ref: string; subject: string; snippet?: string; latestMessageReceivedAt?: string | null; latestMessageSentAt?: string | null; marker: Marker;
  from?: string[]; messageCount?: number; unread?: boolean; starred?: boolean; hasAttachment?: boolean;
  file?: { name: string; mimeType: string }; fileCount?: number };
/** Read and star are the mailbox's own flags. */
export type Flags = { unread?: boolean; starred?: boolean };
export type Folder = "inbox" | "archive" | "trash" | "spam";
/** The folder list, with what the mailbox tells about itself and its counts, where it does. */
export type Folders = Page<NamedRef & { count?: number }> & { account?: { name?: string; address?: string }; draftCount?: number };
export type ListFilter = "all" | "unread" | "starred" | "files";
export type Attachment = { ref: string; name: string; mimeType: string; size: number };
export type Message = { ref: string; subject: string; body: string; from: string; fromName?: string; to: string[]; cc?: string[]; date?: string; html?: string; remoteImages?: boolean;
  attachments?: Attachment[]; bodyUnavailable?: boolean };
export type ThreadDetail = { ref: string; self?: string; subject: string; unread?: boolean; starred?: boolean; messages: Message[]; marker: Marker };
export type NamedRef = { ref: string; name: string };
export type ComposeMode = "reply" | "replyAll" | "forward";
export type OutgoingAttachment = { sourceRef: string } | { name: string; mimeType: string; data: string };
export type DraftContent = { to: string[]; subject: string; body: string; cc?: string[]; bcc?: string[]; doc?: unknown; mode?: ComposeMode; messageRef?: string; attachments?: OutgoingAttachment[] };
export type Draft = DraftContent & { ref: string; version?: string; threadRef?: string };
export type Sent = { ref: string; threadRef: string; pending: boolean };
/** How long a sent message can be taken back. */
export const undoMilliseconds = 10_000;
/** Largest total of files added from the device, as base64 characters (matches the server). */
export const maxAttachmentData = 3_500_000;
export type Page<T> = { items: T[]; nextCursor?: string | null; partial?: boolean };
export type Failure = "unavailable" | "reconnect_needed" | "temporarily_unavailable" | "disabled" | "write_access_needed";
export type Result<T> = { state: "available"; data: T } | { state: Failure };
export type Pending = { state: "pending"; attemptId: string; url: string | null; expiresAt: string };
export type Connected = { state: "connected"; connection: OfficeConnection };

export class OfficeApiError extends Error {
  constructor(readonly status: number) { super(String(status)); }
  /** One neutral 404 covers a closed gate, a missing record, another person's connection and a role without access. */
  get unavailable() { return this.status === 404; }
  get conflict() { return this.status === 409; }
  get signedOut() { return this.status === 401; }
}

export async function call<T>(tenantId: string, init: { method: "GET" | "POST"; body?: unknown; signal?: AbortSignal }): Promise<T> {
  // A write that brings no signal of its own does not wait for ever: not for the answer, and not for the rest of it.
  const limited = init.method === "POST" && !init.signal ? timeLimit(mailTimeLimit) : null;
  try {
    let response: Response;
    try {
      response = await fetch(`/api/workspaces/${tenantId}/office`, { method: init.method, signal: init.signal ?? limited?.signal, cache: "no-store",
        headers: init.body === undefined ? undefined : { "Content-Type": "application/json" }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    } catch (error) {
      if (!limited && error instanceof DOMException && error.name === "AbortError") throw error;
      throw new OfficeApiError(0);
    }
    if (!response.ok) throw new OfficeApiError(response.status);
    return await response.json().catch((error: unknown) => { throw limited?.signal.aborted ? new OfficeApiError(0) : error; }) as T;
  } finally { limited?.done(); }
}

/** Every request names the Harvest connection id; the server resolves the mailbox from the signed-in person, never from the browser. */
export const mailApi = (tenantId: string) => {
  const run = <T,>(action: string, connectionId: string | undefined, input: unknown, signal?: AbortSignal) =>
    call<Result<T>>(tenantId, { method: "POST", signal, body: { action, ...(connectionId ? { connectionId } : {}), input } });
  return {
    overview: (signal?: AbortSignal) => call<OfficeOverview>(tenantId, { method: "GET", signal }),
    startConnect: (platform: OfficePlatform, noticeVersion: number, connectionId?: string) =>
      call<Pending | { state: Failure }>(tenantId, { method: "POST", body: { action: "startConnect", ...(connectionId ? { connectionId } : {}), input: { kind: "mail", platform, noticeVersion } } }),
    finishConnect: (attemptId: string) => call<Connected | { state: "pending" | "failed" }>(tenantId, { method: "POST", body: { action: "finishConnect", input: { attemptId } } }),
    health: (connectionId: string) => call<{ state: string }>(tenantId, { method: "POST", body: { action: "health", connectionId, input: {} } }),
    disconnect: (connectionId: string) => call<{ state: string }>(tenantId, { method: "POST", body: { action: "disconnect", connectionId, input: {} } }),
    folders: (id: string, signal?: AbortSignal) => run<Folders>("folders", id, {}, signal),
    threads: (id: string, input: { cursor?: string; folderRef?: string; search?: string; limit?: number; unread?: boolean; starred?: boolean; files?: boolean }, signal?: AbortSignal) => run<Page<ThreadSummary>>("threads", id, input, signal),
    updateThread: (id: string, threadRef: string, flags: Flags & { folderRef?: Folder }) => run<{ ref: string }>("updateThread", id, { threadRef, ...flags }),
    thread: (id: string, threadRef: string, signal?: AbortSignal) => run<ThreadDetail>("thread", id, { threadRef }, signal),
    marker: (id: string, input: { threadRef: string; read?: boolean; starred?: boolean; contactId?: string | null }) => run<Marker>("marker", id, input),
    drafts: (id: string, cursor?: string, signal?: AbortSignal) => run<Page<Draft>>("drafts", id, cursor ? { cursor } : {}, signal),
    draft: (id: string, draftRef: string, signal?: AbortSignal) => run<Draft>("draft", id, { draftRef }, signal),
    createDraft: (id: string, content: DraftContent, requestId: string) => run<Draft>("createDraft", id, { content, requestId }),
    updateDraft: (id: string, draftRef: string, version: string, content: DraftContent) => run<Draft>("updateDraft", id, { draftRef, version, content }),
    deleteDraft: (id: string, draftRef: string) => run<{ deleted: true }>("deleteDraft", id, { draftRef }),
    reviewMail: (id: string, content: DraftContent & { sendAt?: string }) => run<{ reviewToken: string }>("reviewMail", id, { content }),
    sendMail: (id: string, content: DraftContent & { sendAt?: string }, reviewToken: string, sendKey?: string) => run<Sent>("sendMail", id, { content, reviewToken, ...(sendKey ? { sendKey } : {}) }),
    cancelSend: (id: string, scheduledRef: string) => run<{ draftRef: string }>("cancelSend", id, { scheduledRef }),
  };
};
export type MailApi = ReturnType<typeof mailApi>;

/** Mailbox provider names for the account chip and the connect buttons. Product names live here and in the logo registry, never in the message catalogue. */
export const mailboxLabel: Record<OfficePlatform, string> = { google: "Gmail", microsoft: "Outlook" };
export const platformName: Record<OfficePlatform, "gmail" | "outlook"> = { google: "gmail", microsoft: "outlook" };

/** Newest activity on a thread, for the row time. */
export const threadTime = (thread: ThreadSummary) => thread.latestMessageReceivedAt ?? thread.latestMessageSentAt ?? null;
/** The first mailbox in a sender string such as `Name <a@b.c>`; plain addresses pass through. */
export function senderAddress(from: string) { const match = /<([^<>\s]+)>/.exec(from); return (match ? match[1] : from).trim(); }
/** `Re: ` once, whatever the subject already carries. */
export const replySubject = (subject: string) => /^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`.trim();
/** Splits a recipient field on commas, semicolons and whitespace and drops empties. */
export const parseRecipients = (text: string) => text.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean);
export const validEmail = (value: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
/** "184 KB", "2.4 MB". */
export const fileSize = (bytes: number) => bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : bytes >= 1000 ? `${Math.round(bytes / 1000)} KB` : `${bytes} B`;

/**
 * Who an answer goes to. Reply answers the sender (or, on your own message, the people you wrote to); Reply all adds everyone else who was on it, without
 * your own address.
 */
export function replyRecipients(message: Message, mode: "reply" | "replyAll", self?: string): { to: string[]; cc: string[] } {
  const mine = self?.toLowerCase(), others = (list: string[] = []) => list.map(senderAddress).filter((value) => value && value.toLowerCase() !== mine);
  const from = senderAddress(message.from), own = !!mine && from.toLowerCase() === mine;
  const unique = (list: string[], taken: string[]) => list.filter((value, index) => {
    const same = (other: string) => other.toLowerCase() === value.toLowerCase();
    return !taken.some(same) && list.findIndex(same) === index;
  });
  const to = own ? unique(others(message.to), []) : [from];
  if (mode === "reply") return { to, cc: [] };
  const everyone = own ? to : [...to, ...unique(others(message.to), to)];
  return { to: everyone, cc: unique(others(message.cc), everyone) };
}

export const forwardSubject = (subject: string) => /^(fwd|fw):/i.test(subject) ? subject : `Fwd: ${subject}`;
