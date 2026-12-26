import { sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import * as schema from "../../db/schema";
import { installOpenedIdentifiers } from "../crm-identifiers";
import type { JournalBatch, JournalRow } from "./crypto";

// U01-11: does recorded deletions and withdrawals again on a restored copy (docs/superpowers/specs/2026-12-22-restore-journal-design.md).
// Run by an operator with the database owner's login against an ISOLATED copy, never by the application. Row security is lifted for the owner
// inside this one transaction and put back before it commits, so a failure leaves the copy exactly as it was.

const REPLAY_ACTOR = "restore-replay";
const MARGIN_MS = 5 * 60_000;

/** The rows to replay: every object exported since shortly before the restore point, oldest first, then anything not yet exported. */
export function rowsToReplay(batches: readonly JournalBatch[], restorePoint: Date, unexported: readonly JournalRow[] = []) {
  const wanted = batches.filter((batch) => new Date(batch.exportedAt).getTime() >= restorePoint.getTime() - MARGIN_MS)
    .toSorted((a, b) => a.exportedAt.localeCompare(b.exportedAt) || a.epoch.localeCompare(b.epoch) || (a.rows[0]?.seq ?? 0) - (b.rows[0]?.seq ?? 0));
  return [...wanted.flatMap((batch) => batch.rows), ...unexported];
}

// Counts by kind and reason only: no names, addresses or ids. `fileKeys` are the deleted accounts' stored files, still to be removed.
export type ReplayResult = { applied: Record<string, number>; absent: Record<string, number>; blocked: Record<string, number>; fileKeys: string[] };
type Scope = Pick<ReturnType<typeof drizzle<typeof schema>>, "execute">;
type Outcome = "applied" | "absent" | "linked" | { blocked: string };
type Held = (contact: string) => Promise<Outcome>;
type Group = { ids: Set<string>; held: Held[] };

/** A restored branch keeps the live database's name, so the operator also states the copy's host, read from where the copy
 * was made, and it must be the one the connection string points at. */
export function assertConnectionHost(connectionString: string, host: string) {
  const url = new URL(connectionString);
  if (url.searchParams.has("host") || url.hostname.toLowerCase() !== host.toLowerCase()) throw new Error("WRONG_HOST");
}

/** Refuses a database the operator did not name, or one the application or the worker is connected to: that one is in use. */
async function refuseLiveDatabase(tx: Scope, database: string) {
  const [found] = (await tx.execute<{ name: string; connected: number }>(sql`select current_database() as name,
    (select count(*)::int from pg_stat_activity where datname = current_database() and usename in ('harvest_app', 'harvest_worker')) as connected`)).rows;
  if (found.name !== database) throw new Error("DATABASE_NAME_MISMATCH");
  if (found.connected) throw new Error("APPLICATION_CONNECTED");
}

/** The operator's statement that this database is a copy restored to that moment. Never run against the live database. */
export async function markRestoredCopy(client: PoolClient, database: string, restoredTo: Date) {
  if (!(restoredTo.getTime() <= Date.now())) throw new Error("RESTORE_POINT_INVALID");
  await drizzle(client, { schema }).transaction(async (tx) => {
    await refuseLiveDatabase(tx, database);
    await tx.execute(sql`select set_config('app.restore_journal', 'on', true)`);
    await tx.execute(sql`update restore_epoch set restored_to = ${restoredTo.toISOString()}::timestamptz`);
    await tx.execute(sql`select set_config('app.restore_journal', '', true)`);
  });
}

export async function replayJournal(client: PoolClient, database: string, batches: readonly JournalBatch[], unexported: readonly JournalRow[] = []): Promise<ReplayResult> {
  const db = drizzle(client, { schema });
  return db.transaction(async (tx) => {
    // Before any table is locked or any session ended.
    await refuseLiveDatabase(tx, database);
    const all = async <T extends Record<string, unknown>>(query: SQL) => (await tx.execute<T>(query)).rows as T[];
    const changed = async (query: SQL) => (await tx.execute(query)).rowCount ?? 0;
    const done = (count: number): Outcome => count ? "applied" : "absent";
    const exists = async (table: string) => (await all<{ found: boolean }>(sql`select to_regclass(${"public." + table}) is not null as found`))[0].found;

    const forced = (await all<{ name: string }>(sql`select c.oid::regclass::text as name from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relforcerowsecurity order by 1`)).map((row) => row.name);
    for (const name of forced) await tx.execute(sql.raw(`alter table ${name} no force row level security`));
    const [marker] = await all<{ restored_to: string | Date | null }>(sql`select restored_to from restore_epoch for update`);
    // Thrown inside the transaction: nothing is changed.
    if (!marker?.restored_to) throw new Error("NOT_A_RESTORED_COPY");
    const rows = rowsToReplay(batches, new Date(marker.restored_to), unexported);
    // Stored as the app would refuse to write it (a withdrawal for nobody signed in); put back below.
    await tx.execute(sql`alter table contact_consents disable trigger consent_provenance`);
    const [{ mark }] = await all<{ mark: string }>(sql`select coalesce(max(seq), 0)::text as mark from restore_journal`);
    await tx.execute(sql`insert into users (id, name, email, email_verified) values (${REPLAY_ACTOR}, 'Restore replay', 'restore-replay@deleted.invalid', false)
      on conflict (id) do nothing`);

    // The only place the replay sets whose rows the database functions see; empty strings clear it.
    const within = (tenant: string, user: string) => tx.execute(sql`select set_config('app.tenant_id', ${tenant}, true), set_config('app.user_id', ${user}, true)`);

    // The replay acts as its own account, an admin of one ministry for the length of one row: never as a person's owner.
    async function asAdmin<T>(tenant: string, run: () => Promise<T>) {
      await within(tenant, REPLAY_ACTOR);
      await tx.execute(sql`insert into workspace_members (tenant_id, user_id, role_id) values (${tenant}::uuid, ${REPLAY_ACTOR}, 'admin')`);
      // No `finally`: a failed row rolls its savepoint back, membership and scope included, and a cleanup on the aborted
      // transaction would only replace the real error.
      const result = await run();
      await tx.execute(sql`delete from workspace_members where tenant_id = ${tenant}::uuid and user_id = ${REPLAY_ACTOR}`);
      await within("", "");
      return result;
    }
    const present = async (tenant: string, contact: string) =>
      (await all(sql`select 1 from contacts where tenant_id = ${tenant}::uuid and id = ${contact}::uuid and erased_at is null`)).length > 0;

    // One person may be known by several ids: a merge moves what was recorded on one to the other.
    const groups = new Map<string, Group>();
    const groupOf = (id: string) => {
      let group = groups.get(id);
      if (!group) groups.set(id, group = { ids: new Set([id]), held: [] });
      return group;
    };
    async function onPeople(tenant: string, group: Group, act: Held): Promise<Outcome> {
      let outcome: Outcome = "absent";
      for (const id of group.ids) if (await present(tenant, id)) {
        const result = await act(id);
        if (result !== "absent") outcome = result;
      }
      return outcome;
    }
    const hold = (tenant: string, contact: string, act: Held) => {
      const group = groupOf(contact);
      group.held.push(act);
      return onPeople(tenant, group, act);
    };

    async function merge(tenant: string, source: string, target: string): Promise<Outcome> {
      const from = groupOf(source), into = groupOf(target);
      const both = await present(tenant, source) && await present(tenant, target);
      if (both) await asAdmin(tenant, async () => {
        await installOpenedIdentifiers(tx, { tenantId: tenant, userId: REPLAY_ACTOR }, "crm-erasure", [source, target]);
        await tx.execute(sql`select public.merge_contacts(${tenant}::uuid, ${target}::uuid, ${source}::uuid)`);
      });
      const group = from === into ? into : { ids: new Set([...from.ids, ...into.ids]), held: [...from.held, ...into.held] };
      for (const id of group.ids) groups.set(id, group);
      for (const act of group.held) await onPeople(tenant, group, act);
      return both ? "applied" : "linked";
    }

    async function apply(row: JournalRow): Promise<Outcome> {
      const { kind, day } = row, tenant = row.tenant_id!, subject = row.subject_id, scope = row.scope_id!;
      const purpose = row.purpose, channel = row.channel;
      switch (kind) {
        case "contact_erased":
          return onPeople(tenant, groupOf(subject), (id) => asAdmin(tenant, async () => {
            await installOpenedIdentifiers(tx, { tenantId: tenant, userId: REPLAY_ACTOR }, "crm-erasure", [id]);
            return done((await all<{ erased: boolean }>(sql`select public.erase_contact(${tenant}::uuid, ${id}::uuid) as erased`))[0].erased ? 1 : 0);
          }));
        case "contact_merged":
          return merge(tenant, subject, row.into_id!);
        case "consent_withdrawn":
          // Same day counts as withdrawn. Skipped only when the newest record already says so, or a grant of a later day (both its times) exists:
          // an earlier withdrawal of that day does not cover one given after a grant.
          return hold(tenant, subject, async (id) => done(await changed(sql`insert into contact_consents
              (tenant_id, contact_id, purpose, channel, status, notice_version, source, evidence, recorded_at, occurred_at)
            select ${tenant}::uuid, ${id}::uuid, ${purpose}, ${channel}, 'withdrawn', 'notice-v1', 'Restore replay', 'Withdrawn before the restore', now(), ${day}::date::timestamp at time zone 'UTC'
            where coalesce((select c.status from contact_consents c where c.tenant_id = ${tenant}::uuid and c.contact_id = ${id}::uuid and c.purpose = ${purpose}
                and c.channel = ${channel} and c.redacted_at is null order by c.recorded_at desc, c.occurred_at desc, c.id desc limit 1), '') <> 'withdrawn'
              and not exists (select 1 from contact_consents c where c.tenant_id = ${tenant}::uuid and c.contact_id = ${id}::uuid and c.purpose = ${purpose} and c.channel = ${channel}
                and c.redacted_at is null and c.status = 'granted' and (c.occurred_at at time zone 'UTC')::date > ${day}::date and (c.recorded_at at time zone 'UTC')::date > ${day}::date)`)));
        case "contact_restricted":
          return hold(tenant, subject, async (id) => done(await changed(sql`insert into crm_contact_restrictions (tenant_id, contact_id)
            values (${tenant}::uuid, ${id}::uuid) on conflict do nothing`)));
        case "newsletter_list_unsubscribed":
          return hold(tenant, subject, async (id) => done(await changed(sql`update newsletter_subscriptions s set state = 'unsubscribed', consent_id = null, version = s.version + 1, updated_at = now()
            from newsletter_subscribers p where p.tenant_id = s.tenant_id and p.id = s.subscriber_id and p.tenant_id = ${tenant}::uuid and p.contact_id = ${id}::uuid
              and s.list_id = ${scope}::uuid and s.state <> 'unsubscribed'`)));
        case "newsletter_blocked":
          // The subscriber flag stops every send; the hashed block of the address comes back with the provider's list.
          return hold(tenant, subject, async (id) => done(await changed(sql`update newsletter_subscribers set suppressed = true, version = version + 1, updated_at = now()
            where tenant_id = ${tenant}::uuid and contact_id = ${id}::uuid and not suppressed`)));
        case "connect_response_erased":
          await within(tenant, "");
          if (!(await all(sql`select 1 from campaign_responses where tenant_id = ${tenant}::uuid and id = ${subject}::uuid and status <> 'erased'`)).length) return "absent";
          await tx.execute(sql`select public.connect_scrub_response(${tenant}::uuid, ${subject}::uuid)`);
          return "applied";
        case "connect_response_withdrawn":
          // A withdrawal with no channel covers the purpose on every channel, as the live path stores it.
          await within(tenant, "");
          return done(await changed(sql`insert into campaign_response_consents (tenant_id, response_id, purpose, status, channel, form_version_id, notice_version_id, actor_kind, occurred_at)
            select c.tenant_id, c.response_id, c.purpose, 'withdrawn', ${channel}, c.form_version_id, c.notice_version_id, c.actor_kind, ${day}::date::timestamp at time zone 'UTC'
            from campaign_response_consents c where c.tenant_id = ${tenant}::uuid and c.response_id = ${subject}::uuid and c.purpose = ${purpose} and (${channel}::text is null or c.channel = ${channel}) and c.status = 'granted'
              and not exists (select 1 from campaign_response_consents w where w.tenant_id = c.tenant_id and w.response_id = c.response_id and w.purpose = c.purpose and (w.channel is null or w.channel = ${channel}) and w.status = 'withdrawn')
            limit 1`));
        case "referral_withdrawn":
          return done(await changed(sql`update church_referrals set state = 'withdrawn', decided_at = coalesce(decided_at, now()), version = version + 1
            where id = ${subject}::uuid and state <> 'withdrawn'`));
        case "referral_erased":
          return done(await changed(sql`delete from church_referrals where id = ${subject}::uuid`));
        case "account_deleted": {
          await tx.execute(sql`select set_config('app.user_id', ${subject}, true)`);
          const [{ result }] = await all<{ result: { outcome: string; fileKeys?: string[] } }>(sql`select public.account_delete('DELETE') as result`);
          await tx.execute(sql`select set_config('app.user_id', '', true)`);
          if (result.outcome === "sole_owner") return { blocked: "sole_owner" };
          fileKeys.push(...result.fileKeys ?? []);
          return result.outcome === "deleted" ? "applied" : "absent";
        }
        // The closing keeps its original day, so the 30 days do not start over; the undo lifts only a closing made by its day.
        case "ministry_closed":
          await within(tenant, "");
          return done(await changed(sql`insert into ministry_closings (tenant_id, closed_at)
            select w.tenant_id, ${day}::date::timestamp at time zone 'UTC' from workspaces w where w.tenant_id = ${tenant}::uuid on conflict do nothing`));
        case "ministry_reopened":
          await within(tenant, "");
          return done(await changed(sql`delete from ministry_closings where tenant_id = ${tenant}::uuid and (closed_at at time zone 'UTC')::date <= ${day}::date`));
        // A removal does not undo someone added again later: only a place held by the act's day is taken away.
        case "ministry_member_removed": {
          const where = sql`tenant_id = ${tenant}::uuid and user_id = ${subject} and (created_at at time zone 'UTC')::date <= ${day}::date`;
          return done(await changed(sql`delete from workspace_members where ${where}`));
        }
        case "community_member_removed":
          return done(await changed(sql`update community_memberships set status = 'left', role = 'member', updated_at = now()
            where community_id = ${scope}::uuid and user_id = ${subject} and status = 'active' and (joined_at at time zone 'UTC')::date <= ${day}::date`));
        case "community_member_banned":
          return done(await changed(sql`update community_memberships set status = 'banned', role = 'member', muted_until = null, updated_at = now()
            where community_id = ${scope}::uuid and user_id = ${subject} and status <> 'banned' and coalesce((joined_at at time zone 'UTC')::date, ${day}::date) <= ${day}::date`));
        case "community_email_off":
        case "community_email_blocked":
          return done(await changed(sql`update community_memberships set email_frequency = 'off', email_digest_cursor = null
            where community_id = ${scope}::uuid and user_id = ${subject} and email_frequency <> 'off'`));
        case "own_message_deleted": {
          const channelMessage = await changed(sql`update community_messages set deleted_at = now(), deleted_by = author_id, deleted_kind = 'author', purge_after = now() + interval '30 days'
            where id = ${subject}::uuid and deleted_at is null`);
          return done(channelMessage + await changed(sql`update community_dm_messages set deleted_at = now(), deleted_by = author_id, purge_after = now() + interval '30 days'
            where id = ${subject}::uuid and deleted_at is null`));
        }
        // Invitations to serve (0289). Until its tables exist, refuse rather than pass over them.
        case "serving_ended":
          if (!await exists("volunteer_invitations")) return { blocked: "unknown_kind" };
          // As the app stops someone: the day before, or before the start for a record that had not begun.
          return done(await changed(sql`update volunteers set end_date = greatest(${day}::date - 1, start_date - 1), leader = false
            where tenant_id = ${tenant}::uuid and id = ${subject}::uuid and (end_date is null or end_date > greatest(${day}::date - 1, start_date - 1))`));
        case "invite_blocked":
          if (!await exists("volunteer_invite_blocks")) return { blocked: "unknown_kind" };
          return done(await changed(sql`insert into volunteer_invite_blocks (tenant_id, account_id) values (${tenant}::uuid, ${subject}) on conflict (tenant_id, account_id) do nothing`));
        default: {
          const item = own.get(kind);
          if (!item) return { blocked: "unknown_kind" };
          return done(await changed(sql`delete from ${sql.identifier(item.table)} where ${sql.identifier(item.person)}::text = ${scope} and ${sql.identifier(item.key)}::text = ${subject}`));
        }
      }
    }

    // The own-item kinds, as restore_journal_own() registered them on their tables.
    const own = new Map((await all<{ table: string; args: string }>(sql`select c.relname as table, encode(t.tgargs, 'escape') as args from pg_trigger t
      join pg_proc p on p.oid = t.tgfoid join pg_class c on c.oid = t.tgrelid where p.proname = 'restore_journal_trigger' and t.tgnargs = 3`))
      .map(({ table, args }) => { const [kind, person, key] = args.split("\\000"); return [kind, { table, person, key }] as const; }));
    const fileKeys: string[] = [];
    const result: ReplayResult = { applied: {}, absent: {}, blocked: {}, fileKeys };
    const count = (into: Record<string, number>, name: string) => { into[name] = (into[name] ?? 0) + 1; };
    for (const row of rows) {
      let outcome: Outcome;
      try {
        // Its own savepoint: one row that cannot be applied is reported, and the rest still are.
        outcome = await tx.transaction(async () => apply(row));
      } catch (error) {
        const code = (error as { cause?: { code?: string }; code?: string }).cause?.code ?? (error as { code?: string }).code;
        outcome = { blocked: code ?? "failed" };
      }
      if (outcome === "applied" || outcome === "linked") count(result.applied, row.kind);
      else if (outcome === "absent") count(result.absent, row.kind);
      else count(result.blocked, `${row.kind}:${outcome.blocked}`);
    }

    // Every pending invitation to serve ends at a restore (0289's constraints want the address and member cleared with it).
    if (await exists("volunteer_invitations")) await tx.execute(sql`update volunteer_invitations set status = 'expired', email = null, invited_member_id = null where status = 'pending'`);
    // Nobody stays signed in on a copy that may hold access since taken away.
    await tx.execute(sql`delete from sessions`);
    await tx.execute(sql`delete from verifications`);
    // Written again with their original day, so that restoring this copy later still does them again. Rows the replay's own acts wrote go.
    await tx.execute(sql`delete from restore_journal where seq > ${mark}::bigint`);
    for (const row of rows) await tx.execute(sql`insert into restore_journal (kind, tenant_id, scope_id, subject_id, into_id, purpose, channel, day)
      values (${row.kind}, ${row.tenant_id}::uuid, ${row.scope_id}, ${row.subject_id}, ${row.into_id}, ${row.purpose}, ${row.channel}, ${row.day}::date)`);
    // A new life of the database; the mark goes once nothing is left to do, and stays while something is blocked so it can be run again.
    await tx.execute(Object.keys(result.blocked).length ? sql`update restore_epoch set id = gen_random_uuid()`
      : sql`update restore_epoch set id = gen_random_uuid(), restored_to = null`);
    await tx.execute(sql`insert into audit_logs (tenant_id, actor_id, action, target_id, metadata) values (null, ${REPLAY_ACTOR}, 'restore.replay', null,
      ${JSON.stringify({ rows: String(rows.length), blocked: String(Object.values(result.blocked).reduce((sum, n) => sum + n, 0)) })}::jsonb)`);

    await tx.execute(sql`set constraints all immediate`);
    await tx.execute(sql`alter table contact_consents enable trigger consent_provenance`);
    for (const name of forced) await tx.execute(sql.raw(`alter table ${name} force row level security`));
    return result;
  });
}
