import "server-only";
import { sql } from "drizzle-orm";
import type { Transaction } from "../db/client";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";

/**
 * Takes the person's account row and answers "not found" for a deleted account, so a write of the person's own says so instead of answering with
 * nothing. Rows written for other people need nothing: the database skips them (0282).
 */
export async function requireAccount(tx: Transaction, userId: string) {
  // A share lock: one person's ordinary writes never wait for each other, only for the account's deletion or a change of its address.
  const { rows } = await tx.execute(sql`select 1 from users where id = ${userId} and email not like 'deleted-%@deleted.invalid' for key share`);
  if (!rows.length) throw new AccessError(404, message("Errors.accountNotFound"));
}

/**
 * For the changes that lock or change a row account deletion removes and then write the account row (email change, photo): the deletion holds the
 * account row first, so the other order deadlocks.
 */
export async function lockAccount(tx: Transaction, userId: string) {
  const { rows } = await tx.execute(sql`select 1 from users where id = ${userId} and email not like 'deleted-%@deleted.invalid' for no key update`);
  if (!rows.length) throw new AccessError(404, message("Errors.accountNotFound"));
}
