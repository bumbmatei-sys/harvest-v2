import { createHash, randomUUID } from "node:crypto";
import { FakeMailProvider } from "../mail/fake-provider";
import type { MailAttachment } from "../mail/port";
import { FakeStore } from "./fake-store";
import { demoAddress, demoMailbox } from "./demo-mailbox";
import { safeMailHtml } from "./mail-html";
import { composed, escapeText } from "./mail-compose";
import {
  available, calendarWriteGrant, grant, type EventDetail, type FileDetail, type FileExport, type Health, type OfficeAccount, type OfficeProvider,
  type OfficeResult, type ProviderRequest, type SendContent,
} from "./port";
import { OfficeProviderError, type Credential, type ConnectionKind } from "./types";
import { driveMime } from "../../lib/docs-drive-import";

const testCredential = { secret: "fake-credential" };
type Window = { start: string; end: string };
/** A draft keeps everything the composer needs to reopen it, including which conversation it belongs to. */
type Draft = Omit<SendContent, "sendAt"> & { ref: string; version: string; threadRef?: string };
export type FakeCalendar = { ref: string; name: string; primary?: boolean; readOnly?: boolean; timezone?: string | null };
const defaultCalendars: FakeCalendar[] = [{ ref: "primary", name: "Personal calendar", primary: true, timezone: "America/New_York" }];
type FakeAccount = Omit<OfficeAccount, "kind"> & {
  /** What the account is used for, each with its own health and permission. */ uses: Map<ConnectionKind, Health>;
  calendars: FakeCalendar[];
  events: EventDetail[];
  files: FileDetail[];
  /** Synthetic exports by file reference (Docs import); a file without one cannot be exported. */
  exports: Map<string, Omit<FileExport, "name" | "mimeType">>;
  drafts: Map<string, Draft>;
};
type Attempt = { account: FakeAccount; kind: ConnectionKind; expiresAt: Date; access?: "write" };
const missing = () => new OfficeProviderError("NOT_FOUND");
const conflict = () => new OfficeProviderError("CONFLICT");

function clippedBusy(events: EventDetail[], window: Window, calendarRef?: string) {
  const from = Date.parse(window.start), to = Date.parse(window.end);
  const intervals = events.filter(event => !calendarRef || event.calendarRef === calendarRef)
    .map(event => [Math.max(Date.parse(event.start), from), Math.min(Date.parse(event.end), to)])
    .filter(([start, end]) => start < end).sort(([a], [b]) => a - b);
  const merged: [number, number][] = [];
  for (const [start, end] of intervals) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.map(([start, end]) => ({ start: new Date(start).toISOString(), end: new Date(end).toISOString() }));
}

/**
 * Where the demo calendar's sample event sits: the next whole hour that is at least an hour away, for 30 minutes. A whole hour keeps the event inside one day in every
 * zone whose offset is a multiple of 30 minutes, so it never spans midnight (in UTC or the calendar's zone) whatever time of day the demo is connected, and it is always upcoming.
 */
export function sampleEventWindow(now: Date) {
  const hour = 3_600_000, start = Math.ceil((now.getTime() + hour) / hour) * hour;
  return { start: new Date(start), end: new Date(start + 30 * 60_000) };
}

/** Synthetic Office accounts, isolated by account and profile, with no transport. */
export class FakeOfficeProvider implements OfficeProvider {
  readonly id = "fake" as const;
  private readonly mailbox = new Map<string, FakeMailProvider>();
  private readonly connected = new Map<string, FakeAccount>();
  private readonly attempts = new Map<string, Attempt>();

  private readonly store: FakeStore;

  constructor(secret: string, private readonly now = () => new Date(), private readonly demo = false) {
    this.store = new FakeStore([], secret);
  }

  private getAccount(credential: Credential, account: OfficeAccount) {
    this.store.authorize(credential);
    const known = this.connected.get(account.ref);
    if (!known || known.profileRef !== account.profileRef || !known.uses.has(account.kind) || known.platform !== account.platform) throw missing();
    return known;
  }

  async startConnect(credential: Credential, request: Parameters<OfficeProvider["startConnect"]>[1]) {
    this.store.authorize(credential);
    const now = this.now();
    for (const [ref, attempt] of this.attempts) if (attempt.expiresAt <= now) this.attempts.delete(ref);
    const held = request.existing ?? request.join;
    const known = held ? this.connected.get(held.ref) : undefined;
    if (request.existing && known) this.getAccount(credential, request.existing);
    const account: FakeAccount = known ?? {
      ref: held?.ref ?? randomUUID(), profileRef: held?.profileRef ?? request.profileRef ?? randomUUID(), platform: request.platform, uses: new Map(),
      calendars: structuredClone(defaultCalendars), events: [], files: [], exports: new Map(), drafts: new Map(),
    };
    const expiresAt = new Date(now.getTime() + 30 * 60_000);
    this.attempts.set(request.attemptId, { account, kind: request.kind, expiresAt, access: request.access });
    return { profileRef: account.profileRef, handoffRef: request.attemptId, expiresAt, url: null };
  }

  async finishConnect(credential: Credential, request: Parameters<OfficeProvider["finishConnect"]>[1]): ReturnType<OfficeProvider["finishConnect"]> {
    this.store.authorize(credential);
    const attempt = this.attempts.get(request.handoffRef);
    const account = attempt?.account;
    if (!attempt || !account || attempt.expiresAt <= this.now() || account.profileRef !== request.profileRef ||
      account.platform !== request.platform || attempt.kind !== request.kind || (request.expectedRef && account.ref !== request.expectedRef)) return { state: "failed" };
    const health: Health = { health: "healthy", grants: grant[attempt.kind] | (attempt.access === "write" ? calendarWriteGrant : 0) };
    const firstUse = !this.connected.get(account.ref)?.uses.has(attempt.kind);
    account.uses.set(attempt.kind, health);
    this.connected.set(account.ref, account);
    if (attempt.kind === "mail" && !this.mailbox.has(account.ref)) this.mailbox.set(account.ref, new FakeMailProvider([account.ref], 100, this.now));
    if (firstUse && this.demo) this.seedDemo(credential, { ref: account.ref, profileRef: account.profileRef, platform: account.platform, kind: attempt.kind });
    return { state: "connected", accountRef: account.ref, health: structuredClone(health) };
  }

  /** An open handoff counts as consented: the account is at the provider, whether or not anyone came back to Harvest. */
  async handoffAccount(credential: Credential, request: Parameters<OfficeProvider["handoffAccount"]>[1]): ReturnType<OfficeProvider["handoffAccount"]> {
    this.store.authorize(credential);
    const attempt = this.attempts.get(request.handoffRef);
    if (!attempt) throw missing();
    if (attempt.expiresAt <= this.now() || attempt.account.profileRef !== request.profileRef || attempt.account.platform !== request.platform) return { state: "none" };
    const health: Health = { health: "healthy", grants: grant[attempt.kind] };
    if (!attempt.account.uses.has(attempt.kind)) attempt.account.uses.set(attempt.kind, health);
    this.connected.set(attempt.account.ref, attempt.account);
    return { state: "connected", accountRef: attempt.account.ref };
  }

  /** How many accounts the provider holds (and would bill). */
  accountCount() { return this.connected.size; }
  /** Test hook: at the provider the person picks another account than the one asked for. */
  chooseAnotherAccount(handoffRef: string) {
    const attempt = this.attempts.get(handoffRef);
    if (attempt) attempt.account = { ...attempt.account, ref: randomUUID(), uses: new Map(), files: [], events: [], exports: new Map(), drafts: new Map(), calendars: structuredClone(defaultCalendars) };
  }

  async health(credential: Credential, account: OfficeAccount) {
    return structuredClone(this.getAccount(credential, account).uses.get(account.kind)!);
  }

  async disconnect(credential: Credential, account: OfficeAccount) {
    this.getAccount(credential, account);
    this.connected.delete(account.ref);
    this.mailbox.delete(account.ref);
    for (const [ref, attempt] of this.attempts) if (attempt.account.ref === account.ref) this.attempts.delete(ref);
  }

  async thread(credential: Credential, account: OfficeAccount, threadRef: string) {
    this.getAccount(credential, account);
    const provider = this.mailbox.get(account.ref);
    if (!provider) throw missing();
    const { items } = await provider.listMessages(testCredential, { accountRef: account.ref, threadRef, limit: 100 });
    if (!items.length) throw missing();
    return { ref: threadRef, self: demoAddress, subject: items[0].subject, unread: items.some((m) => m.unread), starred: items.some((m) => m.starred),
      messages: items.map(({ ref, subject, body, from, fromName, to, cc, date, html, attachments }) => ({ ref, subject, body, from, ...(fromName && { fromName }), to, ...(cc && { cc }), ...(date && { date }), ...(html && safeMailHtml(html)), ...(attachments?.length && { attachments }) })) };
  }

  async event(credential: Credential, account: OfficeAccount, eventRef: string, calendarRef?: string) {
    const result = this.getAccount(credential, account).events.find(event => event.ref === eventRef && (!calendarRef || calendarRef === event.calendarRef));
    if (!result) throw missing();
    return structuredClone(result);
  }

  async file(credential: Credential, account: OfficeAccount, fileRef: string) {
    const result = this.getAccount(credential, account).files.find(file => file.ref === fileRef);
    if (!result) throw missing();
    return structuredClone(result);
  }

  async exportFile(credential: Credential, account: OfficeAccount, fileRef: string): Promise<FileExport> {
    const file = await this.file(credential, account, fileRef);
    const exported = this.getAccount(credential, account).exports.get(file.ref);
    if (file.kind !== "file" || !file.mimeType || !exported) throw new OfficeProviderError("UNAVAILABLE");
    return { name: file.name, mimeType: file.mimeType, ...structuredClone(exported) };
  }

  async perform(credential: Credential, account: OfficeAccount, request: ProviderRequest): Promise<OfficeResult> {
    const stored = this.getAccount(credential, account);
    const { input, action } = request;
    const mailbox = this.mailbox.get(account.ref);
    const paged = <T>(rows: T[], input: { cursor?: string; limit?: number }) => available(this.store.page(rows, { ...input, accountRef: account.ref }));
    const getDraft = (ref: string, version?: string) => {
      const result = stored.drafts.get(ref);
      if (!result) throw missing();
      if (version && result.version !== version) throw conflict();
      return result;
    };
    const putDraft = (content: Omit<Draft, "ref" | "version" | "threadRef">, ref?: string) => available(this.putDraft(credential, account, content, ref));
    switch (action) {
      case "threads": return available(await mailbox!.listThreads(testCredential, { ...input, accountRef: account.ref }));
      case "thread": return available(await this.thread(credential, account, input.threadRef));
      case "updateThread":
        mailbox!.updateThread(testCredential, account.ref, input.threadRef, { unread: input.unread, starred: input.starred, folderRef: input.folderRef });
        return available({ ref: input.threadRef });
      case "folders": return available({
        account: { name: "Grace Community Church", address: demoAddress },
        items: [{ ref: "inbox", name: "Inbox", count: mailbox!.unreadCount(testCredential, account.ref, "inbox") }, { ref: "sent", name: "Sent" }, { ref: "archive", name: "Archive", count: mailbox!.unreadCount(testCredential, account.ref, "archive") }, { ref: "spam", name: "Spam", count: mailbox!.unreadCount(testCredential, account.ref, "spam") }, { ref: "trash", name: "Trash", count: mailbox!.unreadCount(testCredential, account.ref, "trash") }],
        draftCount: stored.drafts.size,
      });
      case "labels": return available({ items: [{ ref: "important", name: "Important" }] });
      case "drafts": return paged([...stored.drafts.values()].reverse(), input);
      case "draft": return available(structuredClone(getDraft(input.draftRef)));
      case "createDraft": return this.store.once(account.ref, "draft", input.requestId, input.content, () => putDraft(input.content));
      case "updateDraft":
        getDraft(input.draftRef, input.version);
        return putDraft(input.content, input.draftRef);
      case "deleteDraft":
        getDraft(input.draftRef);
        stored.drafts.delete(input.draftRef);
        return available({ deleted: true });
      case "calendars": return available({ items: structuredClone(stored.calendars) });
      case "events": return paged(stored.events.filter(row => (!input.calendarRef || row.calendarRef === input.calendarRef) &&
        Date.parse(row.start) < Date.parse(input.end) && Date.parse(row.end) > Date.parse(input.start)), input);
      case "event": return available(await this.event(credential, account, input.eventRef, input.calendarRef));
      case "freeBusy": return available({ items: clippedBusy(stored.events, input, input.calendarRef) });
      case "availability": {
        const items: Window[] = [];
        const start = Date.parse(input.start), duration = input.durationMinutes * 60_000;
        let cursor = start;
        for (const block of [...clippedBusy(stored.events, input), { start: input.end, end: input.end }]) {
          for (; cursor + duration <= Date.parse(block.start); cursor += duration) {
            if (items.length === 100) return available({ items, partial: true });
            items.push({ start: new Date(cursor).toISOString(), end: new Date(cursor + duration).toISOString() });
          }
          cursor = Math.max(cursor, Date.parse(block.end));
        }
        return available({ items, partial: false });
      }
      case "createEvent":
      case "updateEvent": {
        const write = () => {
          const calendar = stored.calendars.find(row => row.ref === input.calendarRef);
          if (!calendar) throw missing();
          if (calendar.readOnly) throw new OfficeProviderError("INVALID_REQUEST");
          const previous = action === "updateEvent" ? stored.events.find(event => event.ref === input.eventRef && event.calendarRef === input.calendarRef) : null;
          if (action === "updateEvent" && !previous) throw missing();
          if (previous && "version" in input && previous.version !== input.version) throw conflict();
          const eventRef = previous?.ref ?? randomUUID();
          const meetingKind = account.platform === "google" ? "meet" as const : "teams" as const;
          const { meeting, timezone, ...fields } = input.event;
          const result: EventDetail = { ...fields, ref: eventRef, calendarRef: input.calendarRef, version: randomUUID(), timezone: timezone ?? calendar.timezone ?? undefined,
            meetingLink: meeting ? `https://meeting.example.test/${eventRef}` : null,
            meetingKind: meeting ? meetingKind : undefined,
          };
          stored.events = [...stored.events.filter(event => event.ref !== eventRef), result];
          return available(structuredClone(result));
        };
        return action === "createEvent" ? this.store.once(account.ref, action, input.requestId, input, write) : write();
      }
      case "deleteEvent": {
        const previous = await this.event(credential, account, input.eventRef, input.calendarRef);
        if (previous.version !== input.version) throw conflict();
        stored.events = stored.events.filter(event => event.ref !== previous.ref);
        return available({ deleted: true });
      }
      case "drives": return available({ items: [{ ref: "root", name: "Personal drive" }] });
      case "files": {
        if (input.folderRef && input.folderRef !== "root" && !stored.files.some(row => row.ref === input.folderRef && row.kind === "folder")) throw missing();
        return paged(stored.files.filter(row => input.search
          ? (!input.folderRef || input.folderRef === "root" || input.folderRef === row.parentRef) && row.name.toLowerCase().includes(input.search.toLowerCase())
          : (row.parentRef ?? "root") === (input.folderRef ?? "root")), input);
      }
      case "file": return available(await this.file(credential, account, input.fileRef));
      case "preview": {
        const result = await this.file(credential, account, input.fileRef);
        return result.webUrl ? available({ url: result.webUrl }) : { state: "unavailable" };
      }
      case "downloadLink": {
        const result = await this.file(credential, account, input.fileRef);
        return result.kind === "file" ? available({ url: `https://download.example.test/${encodeURIComponent(result.ref)}` }) : { state: "unavailable" };
      }
      case "picker": return account.platform === "google" ? available({ mode: "inline" }) : { state: "unavailable" };
    }
  }


  private putDraft(credential: Credential, account: OfficeAccount, content: Omit<Draft, "ref" | "version" | "threadRef">, ref: string = randomUUID()): Draft {
    const stored = this.getAccount(credential, account), mailbox = this.mailbox.get(account.ref);
    const threadRef = content.messageRef && content.mode !== "forward" ? mailbox?.findMessage(testCredential, account.ref, content.messageRef).threadRef : undefined;
    const result = { ...structuredClone(content), ref, version: randomUUID(), ...(threadRef && { threadRef }) };
    stored.drafts.set(ref, result);
    return structuredClone(result);
  }

  /** Scheduled messages that can still be taken back, with what was written, so taking one back gives the draft again. */
  private readonly pending = new Map<string, Omit<SendContent, "sendAt">>();

  /** Delivers into the demo mailbox only. Nothing leaves this process. */
  async simulateDelivery(credential: Credential, account: OfficeAccount, content: SendContent, idempotencyKey: string) {
    this.getAccount(credential, account);
    const mailbox = this.mailbox.get(account.ref);
    if (!mailbox) throw missing();
    const { sendAt, ...written } = content;
    const source = content.messageRef ? mailbox.findMessage(testCredential, account.ref, content.messageRef) : undefined;
    const forward = content.mode === "forward", own = composed(content);
    const files: MailAttachment[] = (content.attachments ?? []).map((item) => {
      // The same file gets the same reference, so a repeated delivery is recognised as the same message.
      if ("data" in item) return { ref: createHash("sha256").update(`${item.name}:${item.data}`).digest("hex").slice(0, 32), name: item.name, mimeType: item.mimeType, size: Math.floor(item.data.length * 3 / 4) - (item.data.endsWith("==") ? 2 : item.data.endsWith("=") ? 1 : 0) };
      const kept = source?.attachments?.find((file) => file.ref === item.sourceRef);
      if (!kept) throw new OfficeProviderError("INVALID_REQUEST");
      return kept;
    });
    const to = content.to.length ? content.to : source && !forward ? [source.from] : [];
    const subject = content.subject || (source ? `${forward ? "Fwd" : "Re"}: ${source.subject}` : "");
    if (!to.length || !subject) throw new OfficeProviderError("INVALID_REQUEST");
    // The earlier message travels quoted underneath, as in any mail app.
    const quote = source && { body: source.body.split("\n").map((line) => `> ${line}`).join("\n"), html: `<blockquote>${source.html ?? `<p>${escapeText(source.body)}</p>`}</blockquote>` };
    const result = mailbox.deliver(testCredential, account.ref, {
      from: demoAddress, fromName: "You", to, subject, body: quote ? `${own.body}\n\n${quote.body}` : own.body,
      ...((own.html || source?.html) && { html: `${own.html ?? `<p>${escapeText(own.body)}</p>`}${quote?.html ?? ""}` }),
      ...(content.cc?.length && { cc: content.cc }), ...(content.bcc?.length && { bcc: content.bcc }), ...(files.length && { attachments: files }),
      ...(source && !forward && { threadRef: source.threadRef }),
    }, idempotencyKey, sendAt ? new Date(sendAt) : undefined);
    if (result.pending) this.pending.set(result.ref, structuredClone(written));
    return result;
  }

  /** Undo send: the message is withdrawn and becomes a draft again. */
  async cancelDelivery(credential: Credential, account: OfficeAccount, scheduledRef: string) {
    this.getAccount(credential, account);
    const written = this.pending.get(scheduledRef), mailbox = this.mailbox.get(account.ref);
    if (!written || !mailbox) throw missing();
    mailbox.withdraw(testCredential, account.ref, scheduledRef);
    this.pending.delete(scheduledRef);
    return { draftRef: this.putDraft(credential, account, written).ref };
  }

  /** Test and demo helper: the provider changes an event on its side, so its version moves. */
  touchEvent(credential: Credential, account: OfficeAccount, eventRef: string) {
    const event = this.getAccount(credential, account).events.find(row => row.ref === eventRef);
    if (!event) throw missing();
    event.version = randomUUID();
  }

  seed(credential: Credential, account: OfficeAccount, values: { messages?: Parameters<FakeMailProvider["seedMessage"]>[1][]; calendars?: FakeCalendar[]; events?: EventDetail[]; files?: FileDetail[];
    exports?: Record<string, Omit<FileExport, "name" | "mimeType">> }) {
    const stored = this.getAccount(credential, account);
    if (values.calendars) stored.calendars = structuredClone(values.calendars);
    for (const message of values.messages ?? []) this.mailbox.get(account.ref)?.seedMessage(account.ref, message);
    if (values.events) stored.events = structuredClone(values.events).map(event => ({ version: "seed", ...event }));
    if (values.files) stored.files = structuredClone(values.files);
    if (values.exports) stored.exports = new Map(Object.entries(structuredClone(values.exports)));
  }

  private seedDemo(credential: Credential, account: OfficeAccount) {
    if (account.kind === "mail") this.seed(credential, account, { messages: demoMailbox(this.now()) });
    if (account.kind === "calendar") {
      const window = sampleEventWindow(this.now());
      this.seed(credential, account, { events: [{
        ref: "sample-event", calendarRef: "primary", title: "Planning meeting", start: window.start.toISOString(),
        end: window.end.toISOString(), attendees: ["participant@example.test"], meetingLink: null,
      }] });
    }
    // The document and the spreadsheet are what Docs can import (synthetic exports only; docs/acceptance/docs-drive-import.md).
    const google = account.platform === "google";
    if (account.kind === "files") this.seed(credential, account, { files: [
      { ref: "sample-file", name: "Meeting agenda.txt", kind: "file", parentRef: null, mimeType: "text/plain", size: 27, webUrl: null },
      { ref: "sample-doc", name: google ? "Service plan" : "Service plan.docx", kind: "file", parentRef: null, mimeType: google ? driveMime.googleDoc : driveMime.word,
        size: null, webUrl: null, modifiedAt: "2026-12-01T10:00:00.000Z" },
      { ref: "sample-sheet", name: google ? "Volunteer rota" : "Volunteer rota.xlsx", kind: "file", parentRef: null, mimeType: google ? driveMime.googleSheet : driveMime.excel,
        size: null, webUrl: null, modifiedAt: "2026-12-02T10:00:00.000Z" },
    ], exports: {
      "sample-doc": { format: "html", text: "<html><head><style>.c1{font-weight:400}</style></head><body><h1 class=\"c1\">Service plan</h1><p>Welcome and <b>opening prayer</b>.</p><ul><li>Worship</li><li>Message</li></ul></body></html>" },
      "sample-sheet": { format: "csv", text: "Name,Role,Sunday\nSample Person,Greeter,7 Dec\nExample Helper,Coffee,14 Dec\n" },
    } });
  }

  setHealth(credential: Credential, account: OfficeAccount, value: Health) {
    this.getAccount(credential, account).uses.set(account.kind, structuredClone(value));
  }
}
