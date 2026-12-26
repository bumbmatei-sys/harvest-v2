import type { Pool } from "pg";

/**
 * For tests of a staff area's own rules (roles, what is shown, what is logged): every signed-in person counts as having passed the second check, in this test database only.
 * The check itself, and that every staff function asks for it, is tested in platform-second-check.test.ts.
 */
export const passSecondCheck = (owner: Pick<Pool, "query">) => owner.query(
  "create or replace function public.platform_checked_within(p_minutes integer) returns boolean language sql security definer set search_path = pg_catalog, pg_temp as 'select true'");
