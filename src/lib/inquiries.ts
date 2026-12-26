import { z } from "zod";
import { ministerReportReasons } from "./minister-search";

const note = (max: number) => z.string().trim().max(max);
/** An invitation's optional terms: whether travel is covered and how it is paid. No amounts. */
export const travelTerms = ["covered", "not_covered", "discuss"] as const;
export const payTerms = ["volunteer", "honorarium", "paid", "discuss"] as const;
export const invitationInput = z.strictObject({
  role: note(80).default(""), message: note(1000).min(1), startsOn: z.iso.date().nullable().default(null), endsOn: z.iso.date().nullable().default(null),
  online: z.boolean().default(false), place: note(120).default(""),
  travel: z.enum(["", ...travelTerms]).default(""), pay: z.enum(["", ...payTerms]).default(""),
}).refine((input) => input.endsOn === null || (input.startsOn !== null && input.startsOn <= input.endsOn), { path: ["endsOn"] });
export const churchInquiryInput = z.strictObject({ purpose: z.enum(["contact", "visit"]), message: note(1000).min(1), shareEmail: z.boolean().default(false), visitOn: z.iso.date().nullable().default(null) });
/** What a minister may do with an invitation. Blocking and reporting are never announced to the church. */
export const invitationAction = z.strictObject({ action: z.enum(["accept", "decline", "block", "report"]), reply: note(1000).default(""), reason: z.enum(ministerReportReasons).optional() })
  .refine((input) => input.action !== "report" || input.reason !== undefined, { path: ["reason"] });
export const churchInquiryAction = z.strictObject({ action: z.enum(["accept", "decline", "block"]), reply: note(1000).default("") });

/** `expired`: 30 days without an answer; shown as "No answer". */
export type InquiryStatus = "sent" | "accepted" | "declined" | "withdrawn" | "expired";
type Detail = { role: string; message: string; startsOn: string | null; endsOn: string | null; online: boolean; place: string; travel: "" | (typeof travelTerms)[number]; pay: "" | (typeof payTerms)[number]; status: InquiryStatus; reply: string; createdAt: string };
export type SentInvitation = Detail & { id: string; ministerId: string; name: string | null; /** Set after a no, while the same one cannot be sent again. */ againFrom: string | null };
export type ReceivedInvitation = Detail & { id: string; name: string; reported: boolean };
export type ChurchInquiry = { id: string; name: string; email: string | null; purpose: "contact" | "visit"; visitOn: string | null; message: string; status: InquiryStatus; reply: string; createdAt: string };
export type MyInquiries = { received: ReceivedInvitation[]; sent: SentRequest[] };
export type SentRequest = { id: string; ministryId: string; purpose: "contact" | "visit"; visitOn: string | null; message: string; status: InquiryStatus; reply: string; createdAt: string };
/** For an invitation, `unavailable` covers both "takes no invitations" and "has blocked you", so a block is never announced. A blocked person writing a church gets 404, as for any church that cannot receive. */
export type SendOutcome = "sent" | "pending" | "unavailable" | "wait";
