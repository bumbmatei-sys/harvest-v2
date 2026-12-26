import { sql, type SQLWrapper } from "drizzle-orm";

/** `column` contains the typed text (a `%…%` pattern, already escaped), without case or accents (public.search_fold, 0449). */
export const foldedLike = (column: SQLWrapper, pattern: string) => sql`public.search_fold(${column}) like public.search_fold(${pattern})`;
