import { z } from "zod";

/** Help: what a person may send. The same limits stand in the database (0392). */
export const helpLimits = { text: 4000, pictures: 3, pictureEdge: 1600, pictureBytes: 600 * 1024, title: 200, published: 2000 } as const;
export const helpKinds = ["problem", "idea"] as const;
export const helpStates = ["received", "working", "fixed"] as const;
export const helpWeights = ["little", "going", "stuck"] as const;
export const helpTopics = ["people", "services", "events", "giving", "newsletter", "community", "other"] as const;
export type HelpKind = (typeof helpKinds)[number];
export type HelpState = (typeof helpStates)[number];

const words = (max: number) => z.string().trim().min(1).max(max).refine((value) => value.isWellFormed() && !value.includes("\u0000"));
// "Details we add": plain names only. No ids, addresses or anything about other people can ride along.
const plain = (max: number) => z.string().max(max).regex(/^[A-Za-z0-9 .,:+()&\/_-]*$/).refine((value) => !/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value) && !value.includes("://"));
export const helpDetails = z.object({ screen: plain(60), version: plain(40), device: plain(40), browser: plain(40), time: z.iso.datetime() }).strict();
export const reportInput = z.object({ clientKey: z.uuid(), kind: z.enum(helpKinds), text: words(helpLimits.text), weight: z.enum(helpWeights).optional(), topic: z.enum(helpTopics).optional(), details: helpDetails.optional() }).strict();
export const messageInput = z.object({ text: words(helpLimits.text) }).strict();
export const staffAnswerInput = z.object({ text: words(helpLimits.text).optional(), state: z.enum(helpStates).optional() }).strict().refine((value) => value.text !== undefined || value.state !== undefined);
export const publishInput = z.object({ kind: z.enum(["issue", "news"]), id: z.uuid().nullable().default(null), title: words(helpLimits.title), text: z.string().trim().max(helpLimits.published).default(""),
  state: z.enum(helpStates).optional(), published: z.boolean(), picture: z.string().regex(/^[A-Za-z]{1,40}$/).nullable().default(null) }).strict();

export type HelpReportRow = { id: string; kind: HelpKind; state: HelpState; start: string; createdAt: string; lastMessageAt: string; unread: boolean };
export type HelpReport = { id: string; kind: HelpKind; state: HelpState; text: string; createdAt: string;
  messages: { id: string; fromHarvest: boolean; text: string; createdAt: string; removed: boolean }[]; pictures: { id: string; removed: boolean }[] };
export type KnownIssue = { id: string; title: string; body: string; state: HelpState; since: string; updatedAt: string; count: number; mine: boolean };
export type HelpNews = { id: string; title: string; body: string; picture: string | null; publishedAt: string };
