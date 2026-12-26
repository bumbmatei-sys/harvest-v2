import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { publishInput, staffAnswerInput } from "../lib/help";
import { AccessError } from "./permissions";
import { requireHelp } from "./help";
import { withUser } from "./tenancy";

// Help, Harvest's side. The route checks the role (requireStaff); each database function checks it again and writes the staff audit row.
const uuid = z.uuid();
const missing = () => new AccessError(404, message("Errors.workspaceUnavailable"));
async function call<T>(db: Database, user: string, query: SQL): Promise<T> {
  requireHelp();
  try { return await withUser(db, user, async (tx) => (await tx.execute<{ v: T }>(query)).rows[0].v); }
  catch (error) {
    for (let e = error as { message?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) if (e.message?.includes("not staff")) throw missing();
    throw error;
  }
}
const found = <T>(value: T | null) => { if (value === null || value === false) throw missing(); return value; };

export const staffReports = (db: Database, user: string, state: string | null) =>
  call<unknown[]>(db, user, sql`select public.help_staff_list(${z.enum(["received", "working", "fixed"]).nullable().parse(state)}) as v`);
export const staffReport = async (db: Database, user: string, id: string) => found(await call<object | null>(db, user, sql`select public.help_staff_report(${uuid.parse(id)}::uuid) as v`));
export const staffPicture = async (db: Database, user: string, id: string) => found(await call<Buffer | null>(db, user, sql`select public.help_staff_picture(${uuid.parse(id)}::uuid) as v`));
export async function staffAnswer(db: Database, user: string, id: string, raw: unknown) {
  const input = staffAnswerInput.parse(raw);
  found(await call<boolean>(db, user, sql`select public.help_staff_answer(${uuid.parse(id)}::uuid, ${input.text ?? null}, ${input.state ?? null}) as v`));
  return staffReport(db, user, id);
}
export async function staffRemove(db: Database, user: string, kind: string, id: string) {
  found(await call<boolean>(db, user, sql`select public.help_staff_remove(${z.enum(["message", "picture"]).parse(kind)}, ${uuid.parse(id)}::uuid) as v`));
  return { removed: true };
}
export const staffPublished = (db: Database, user: string) => call<object>(db, user, sql`select public.help_staff_published() as v`);
export async function staffPublish(db: Database, user: string, raw: unknown) {
  const input = publishInput.parse(raw);
  return { id: found(await call<string | null>(db, user, sql`select public.help_staff_publish(${input.kind}, ${input.id}::uuid, ${input.title}, ${input.text}, ${input.state ?? null}, ${input.published}, ${input.picture}) as v`)) };
}
