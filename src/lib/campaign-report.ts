import { z } from "zod";

/** A project report's figures, counted from the real records. A count under five about people who asked for follow-up is not given (`null`). */
/** The most files one report takes as evidence. */
export const reportFileLimit = 20;
export type ReportFigures = {
  tasks: { done: number; total: number };
  milestones: { reached: number; total: number };
  events: number | null;
  team: number | null;
  followUp: { opened: number | null; connected: number | null } | null;
  budget: { currency: string; plannedCents: string; spentCents: string } | null;
  /** Expenses in other currencies; absent on reports finished before. */
  otherSpent?: { currency: string; spentCents: string }[];
  /** WF-08: separate counts, never added together. Each is `null` when under five or not this reader's to see; absent on reports finished before. */
  scans?: number | null; responses?: number | null; registrations?: number | null; attendance?: number | null; invited?: number | null; joined?: number | null;
};
export type ReportStatus = "draft" | "review" | "finished";
export type ReportView = {
  id: string; version: number; status: ReportStatus; summary: string; revision: number; finishedAt: string | null; finishedByName: string | null;
  figures: ReportFigures;
  /** Money raised, one line per currency with gifts; null for a reader who may not see gifts (the gifts are still in the report). */
  raised: { currency: string; raisedCents: string }[] | null;
  /** Pledges per currency, under the same rule as money raised. */
  pledged: { currency: string; pledgedCents: string }[] | null;
  /** The evidence files this reader may see. */
  evidence: ReportFile[];
};
export type ReportFile = { id: string; name: string; /** Deleted in Files: its line stays, without the name. */ deleted?: true };
export type CampaignReportView = { open: ReportView | null; finished: ReportView[]; write: boolean; finish: boolean;
  /** The project's files this person may see, to pick evidence from while a report is a draft. */
  files: ReportFile[] };

export const reportAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start") }),
  z.strictObject({ action: z.literal("revise") }),
  z.strictObject({ action: z.enum(["save", "submit", "reopen", "finish"]), revision: z.number().int().min(1), summary: z.string().trim().max(5000).optional(), evidence: z.array(z.uuid()).max(reportFileLimit).optional() }),
]);
/** Counts of people are shown only from five up (zero is nothing to hide). */
export const suppressed = (count: number) => count === 0 || count >= 5 ? count : null;
