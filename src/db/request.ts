import { sharedScope } from "../lib/shared-scope";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Client, type Pool, type QueryConfig } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type DatabaseRole = "app" | "worker";
type HyperdriveBinding = { connectionString: string };
export type DatabaseEnvironment =
  | { runtime: "node"; role: DatabaseRole; pool: Pool; database?: string }
  | { runtime: "workers"; role: DatabaseRole; APP_HYPERDRIVE?: HyperdriveBinding; WORKER_HYPERDRIVE?: HyperdriveBinding; database?: string };

const roleNames = { app: "harvest_app", worker: "harvest_worker" } as const;
/** Cloudflare lets one Worker invocation hold six connections open at once (sockets and fetches together); a request uses at most this many for the database. */
export const MAX_REQUEST_CONNECTIONS = 3;
const requestDatabase = sharedScope<Database>("request-database");
const transactionDatabase = sharedScope<Database>("transaction-database");

export function getRequestDb() {
  return requestDatabase.getStore();
}

// A deployed Hyperdrive binding carries generated credentials and a generated database name, not the origin's (CF-02 staging, 26 Nov).
// Its URL can only rule out the other Harvest logins; verifyRole checks the real origin principal and database after connecting.
export function runtimeConnectionString(value: string | undefined, role: DatabaseRole, source: "direct" | "hyperdrive" = "direct"): string {
  try {
    if (value) {
      const url = new URL(value);
      const user = decodeURIComponent(url.username);
      if (["postgresql:", "postgres:"].includes(url.protocol) && url.hostname && url.pathname.length > 1 &&
          (user === roleNames[role] || (source === "hyperdrive" && user !== "" && !user.startsWith("harvest_"))) &&
          !["user", "host", "port", "options"].some((key) => url.searchParams.has(key))) return value;
    }
  } catch {
    // Parsing errors may include the URL and must never leave this boundary.
  }
  throw new Error("DATABASE_URL_INVALID");
}

async function verifyRole(client: Pick<Client, "query">, role: DatabaseRole, database: string | undefined) {
  // Bindings can be misprovisioned even with a valid URL. Check the connected
  // principal before handing out a handle. Do not select or switch roles.
  const { rows: [result] } = await client.query<{ allowed: boolean }>(`
    select session_user = current_user and current_user = $1 and ($2::text is null or current_database() = $2)
      and not (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolinherit or r.rolreplication)
      and not exists (select 1 from pg_catalog.pg_auth_members where member = r.oid)
      and not exists (select 1 from pg_catalog.pg_database where datname = current_database() and datdba = r.oid)
      and not exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relowner = r.oid)
      and not exists (select 1 from pg_catalog.pg_namespace where nspname = 'public' and nspowner = r.oid)
      and not exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proowner = r.oid)
      as allowed
    from pg_catalog.pg_roles r where r.rolname = current_user`, [roleNames[role], database ?? null]);
  if (!result?.allowed) throw new Error("DATABASE_PRINCIPAL_INVALID");
}

type Slot = { client: Pick<Client, "query">; busy: boolean; ready: boolean; close: (discard: boolean) => Promise<void> | void };

/**
 * Runs `run` with a request-scoped database handle. By default every query and transaction of the request shares one connection, one after
 * another. With `connections` above 1 (Phase 8 speed: the Worker's page requests), work the request starts side by side, such as the loaders of a
 * page that awaits them together, may run on up to that many connections at once. Each extra connection opens only when work is waiting for one,
 * and passes the same principal check as the first before any query runs on it. Every connection still carries one transaction at a time, and
 * nothing about the access checks inside a transaction changes. With more than one connection the raw `connection` handle is not offered,
 * because statements sent through it could land on different connections. Work started together may then finish in any order (pages and the
 * buffered API routes alike), so code that needs one write to land before another read must await it first, as it must on the Node pool.
 */
export async function withDb<T>(env: DatabaseEnvironment, run: (db: Database, connection: Pick<Client, "query">) => Promise<T>,
  { signal, timeoutMs, connections = 1 }: { signal?: AbortSignal; timeoutMs?: number; connections?: number } = {}): Promise<T> {
  if (env.runtime !== "node" && env.runtime !== "workers") throw new Error("DATABASE_RUNTIME_INVALID");
  if (env.role !== "app" && env.role !== "worker") throw new Error("DATABASE_ROLE_INVALID");
  if (!Number.isInteger(connections) || connections < 1 || connections > MAX_REQUEST_CONNECTIONS) throw new Error("DATABASE_CONNECTIONS_INVALID");
  const deadline = timeoutMs ?? (env.runtime === "workers" ? 15_000 : undefined);
  const cancellation = new AbortController();
  const abort = () => cancellation.abort(signal?.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
  const timer = deadline === undefined ? undefined : setTimeout(() => {
    cancellation.abort(new DOMException("DATABASE_REQUEST_TIMEOUT", "TimeoutError"));
  }, deadline);
  const slots: Slot[] = [];
  const waiting: Array<{ resolve: (slot: Slot) => void; reject: (error: unknown) => void }> = [];
  let limit = connections;
  let opening = 0;
  let finished = false;
  let pending = 0;
  let rejectOnAbort: (() => void) | undefined;
  // Closes one connection that failed to open, unless the end of the request has already closed it.
  const drop = async (slot: Slot) => {
    const at = slots.indexOf(slot);
    if (at < 0) return;
    slots.splice(at, 1);
    await slot.close(true);
  };
  const closeAll = async (discard: boolean) => {
    const open = slots.splice(0);
    await Promise.all(open.map((slot) => slot.close(discard)));
  };
  try {
    cancellation.signal.throwIfAborted();
    const cancelled = new Promise<never>((_, reject) => {
      rejectOnAbort = () => reject(cancellation.signal.reason);
      cancellation.signal.addEventListener("abort", rejectOnAbort, { once: true });
    });
    // Connects and checks the principal. The slot is listed as soon as it is connected, so an abort or the end of the request closes it.
    const openSlot = async (): Promise<Slot> => {
      let slot: Slot;
      if (env.runtime === "node") {
        const client = await env.pool.connect();
        // The shared pool can deliver a checkout after the caller's deadline.
        if (cancellation.signal.aborted || finished) {
          client.release(true);
          cancellation.signal.throwIfAborted();
          throw new Error("DATABASE_REQUEST_ENDED");
        }
        const onError = (error: Error) => cancellation.abort(error);
        client.on("error", onError);
        slot = { client, busy: true, ready: false, close: (discard) => {
          client.release(discard);
          client.removeListener("error", onError);
        } };
        slots.push(slot);
      } else {
        const binding = env.role === "app" ? env.APP_HYPERDRIVE : env.WORKER_HYPERDRIVE;
        const connectionString = runtimeConnectionString(binding?.connectionString, env.role, "hyperdrive");
        const client = new Client({ connectionString, connectionTimeoutMillis: 15_000 });
        // Query errors reach the caller. Handle socket errors emitted between queries.
        client.on("error", (error) => cancellation.abort(error));
        slot = { client, busy: true, ready: false, close: () => client.end() };
        slots.push(slot);
        if (cancellation.signal.aborted || finished) {
          cancellation.signal.throwIfAborted();
          throw new Error("DATABASE_REQUEST_ENDED");
        }
        try {
          await Promise.race([client.connect(), cancelled]);
        } catch (error) {
          await drop(slot);
          throw error;
        }
      }
      try {
        await Promise.race([verifyRole(slot.client, env.role, env.database), cancelled]);
      } catch (error) {
        // Never hand out, or keep, a connection whose principal was not proven.
        await drop(slot);
        throw error;
      }
      slot.ready = true;
      return slot;
    };
    // The first connection opens before `run`, as it always has: a bad binding or principal fails the request before any work.
    const first = await Promise.race([openSlot(), cancelled]);
    first.busy = false;

    const checkOpen = () => {
      cancellation.signal.throwIfAborted();
      if (finished) throw new Error("DATABASE_REQUEST_ENDED");
    };
    // A connection that is free goes to the longest-waiting operation; otherwise a new one opens while under the limit, else the operation waits.
    const acquire = async (): Promise<Slot> => {
      checkOpen();
      const idle = slots.find((slot) => !slot.busy);
      if (idle) { idle.busy = true; return idle; }
      // Connections still opening are counted once, through `opening`.
      if (slots.filter((slot) => slot.ready).length + opening < limit) {
        opening += 1;
        try {
          return await openSlot();
        } catch (error) {
          // A connection that cannot prove its principal fails the whole request. Any other failure to open one more connection
          // (busy database, network) is not fatal: stop opening more and wait for one already open.
          if (error instanceof Error && error.message === "DATABASE_PRINCIPAL_INVALID") { cancellation.abort(error); throw error; }
          checkOpen();
          limit = Math.max(1, slots.filter((slot) => slot.ready).length);
        } finally {
          opening -= 1;
        }
        // A connection may have come free while this one was opening: look again before waiting.
        return acquire();
      }
      return new Promise<Slot>((resolve, reject) => { waiting.push({ resolve, reject }); });
    };
    const release = (slot: Slot) => {
      const next = waiting.shift();
      if (next) next.resolve(slot);
      else slot.busy = false;
    };
    cancellation.signal.addEventListener("abort", () => {
      for (const waiter of waiting.splice(0)) waiter.reject(cancellation.signal.reason);
    }, { once: true });
    // A pg connection can carry only one transaction at a time. Each root query and each whole transaction holds one connection until it ends,
    // so parallel callers never interleave statements on a connection.
    const schedule = <R>(operation: (client: Pick<Client, "query">) => Promise<R>): Promise<R> => {
      if (transactionDatabase.getStore() === db) return Promise.reject(new Error("DATABASE_USE_TRANSACTION_HANDLE"));
      pending += 1;
      return (async () => {
        const slot = await acquire();
        try {
          checkOpen();
          return await operation(slot.client);
        } finally {
          release(slot);
        }
      })().finally(() => { pending -= 1; });
    };
    // Drizzle and the worker runners use the promise-based pg query protocol.
    const query = ((text: string | QueryConfig, values?: unknown[]) => schedule((client) => client.query(text, values))) as Client["query"];
    const connection = connections === 1 ? { query } : {
      query: (() => Promise.reject(new Error("DATABASE_RAW_CONNECTION_UNAVAILABLE"))) as unknown as Client["query"],
    };
    const db: Database = drizzle({ query } as Client, { schema });
    db.transaction = (work, config) => schedule(async (client) => {
      let active = true;
      const transactionDb = drizzle({
        query: (text: QueryConfig, values?: unknown[]) => {
          checkOpen();
          if (!active) throw new Error("DATABASE_TRANSACTION_ENDED");
          return client.query(text, values);
        },
      } as Client, { schema });
      try {
        return await transactionDb.transaction((tx) => transactionDatabase.run(db, work, tx), config);
      } finally {
        active = false;
      }
    });
    const result = await Promise.race([requestDatabase.run(db, run, db, connection), cancelled]);
    if (pending) throw new Error("DATABASE_WORK_PENDING");
    finished = true;
    await closeAll(false);
    return result;
  } finally {
    finished = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    if (rejectOnAbort) cancellation.signal.removeEventListener("abort", rejectOnAbort);
    for (const waiter of waiting.splice(0)) waiter.reject(new Error("DATABASE_REQUEST_ENDED"));
    await closeAll(true);
  }
}
