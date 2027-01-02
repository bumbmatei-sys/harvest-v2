import { z } from "zod";

/** The Income and expenses filters (src/lib/ministry-ledger.ts LedgerFilters). */
export const ledgerFiltersSchema = z.object({
  type: z.enum(["income", "expense"]).optional(), from: z.iso.date().optional(), to: z.iso.date().optional(),
  category: z.string().min(1).max(80).optional(), campaignId: z.uuid().optional(),
}).strict();
