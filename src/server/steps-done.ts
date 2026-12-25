import { sql, type AnyColumn } from "drizzle-orm";

/** The stored ticks with these added, worked out inside the update: two loads at the same moment keep each other's steps. */
export const addSteps = (column: AnyColumn, fresh: readonly string[]) =>
  sql<string[]>`(select jsonb_agg(distinct step) from jsonb_array_elements_text(coalesce(${column}, '[]'::jsonb) || ${JSON.stringify(fresh)}::jsonb) as step)`;
