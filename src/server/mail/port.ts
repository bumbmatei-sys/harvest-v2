import type { AccountProvider, Credential, Page, Query } from "../office-provider/types";
export type MailThread = { ref: string; subject: string; snippet?: string; from?: string[]; latestMessageReceivedAt?: string | null; messageCount?: number; unread?: boolean; starred?: boolean; hasAttachment?: boolean;
  /** The first file of the conversation and how many it holds. */
  file?: { name: string; mimeType: string }; fileCount?: number };
export type MailAttachment = { ref: string; name: string; mimeType: string; size: number };
export type MailMessage = { ref: string; threadRef: string; subject: string; body: string; from: string; to: string[]; labelRefs: string[];
  fromName?: string; cc?: string[]; bcc?: string[]; date?: string; html?: string; attachments?: MailAttachment[]; unread?: boolean; starred?: boolean };
export type MailDraft = { ref: string; to: string[]; subject: string; body: string };
/** A message ready to leave: text, HTML and files already resolved. */
export type OutgoingMail = Pick<MailMessage, "from" | "fromName" | "subject" | "body" | "to" | "cc" | "bcc" | "html" | "attachments"> & { threadRef?: string };
export type MailLabel = { ref: string; name: string };
export type MailWrite = { accountRef: string; idempotencyKey: string; to: string[]; subject: string; body: string; scheduledFor?: string };
export type SendCap = { dailyLimit: number; used: number; remaining: number; resetsAt: string };
export interface MailProvider extends AccountProvider {
  listThreads(c: Credential, q: Query & { folderRef?: string; unread?: boolean; starred?: boolean }): Promise<Page<MailThread>>;
  listMessages(c: Credential, q: Query & { threadRef: string }): Promise<Page<MailMessage>>;
  send(c: Credential, input: MailWrite): Promise<{ ref: string }>;
  reply(c: Credential, input: MailWrite & { messageRef: string }): Promise<{ ref: string }>;
  forward(c: Credential, input: MailWrite & { messageRef: string }): Promise<{ ref: string }>;
  saveDraft(c: Credential, input: Omit<MailWrite, "idempotencyKey"> & { draftRef?: string }): Promise<MailDraft>;
  deleteDraft(c: Credential, accountRef: string, draftRef: string): Promise<void>;
  listDrafts(c: Credential, q: Query): Promise<Page<MailDraft>>;
  listLabels(c: Credential, accountRef: string): Promise<MailLabel[]>;
  setLabels(c: Credential, accountRef: string, messageRef: string, labelRefs: string[]): Promise<void>;
  getSendCap(c: Credential, accountRef: string): Promise<SendCap>;
}
