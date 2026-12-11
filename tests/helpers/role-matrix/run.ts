import { randomUUID } from "node:crypto";
import { getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { beforeAll, expect, it } from "vitest";
import { auditLogs } from "@/db/schema";
import type { MatrixCase, MatrixFixture, Staff } from "./cases";
import { origin, setupRoleMatrix, type ExtraCollaborator, type ExtraUser } from "./fixture";

type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
const routes = import.meta.glob<Record<string, Handler>>("../../../src/app/api/**/route.ts");

export async function snapshot(fixture: MatrixFixture, tables: readonly PgTable[], denialAuditAction?: string) {
  // Read committed rows as the fixture admin, so RLS cannot hide a side effect from this assertion.
  const values = [...new Set([...tables, auditLogs])].map((table) => {
    const name = getTableName(table);
    const filter = table === auditLogs && denialAuditAction
      ? " WHERE (action = $1 AND metadata->>'outcome' IN ('not_found', 'forbidden')) IS NOT TRUE"
      : "";
    return `(SELECT coalesce(jsonb_agg(to_jsonb(entry) ORDER BY to_jsonb(entry)), '[]') FROM "public"."${name}" AS entry${filter})`;
  });
  const result = await fixture.admin.query(`SELECT jsonb_build_array(${values.join(", ")}) AS state`, denialAuditAction ? [denialAuditAction] : []);
  return result.rows[0].state;
}

export function runRoleMatrix<Records>(
  rows: MatrixCase<Records>[],
  seed: (fixture: MatrixFixture) => Promise<Records>,
  extraCollaborators?: ExtraCollaborator[],
  extraUsers?: ExtraUser[],
) {
  let fixture: MatrixFixture;
  let records: Records;
  beforeAll(async () => {
    fixture = await setupRoleMatrix(extraCollaborators, extraUsers);
    records = await seed(fixture);
  }, 120_000);

  it.each(rows.map((row) => ({ ...row, description: row.scenario ?? "role contract" })))("$method $path checks $description", async (row) => {
    const load = routes[`../../../src/app${row.path}/route.ts`];
    expect(load, row.path).toBeDefined();
    const handler = (await load())[row.method];
    expect(handler, row.method).toBeDefined();
    const unrelated = fixture.actors.find((actor) => actor.area && actor.area !== row.grants?.[0] && actor.level === "manage");
    const actors = fixture.actors.filter((actor) => !actor.area || actor.area === row.grants?.[0] || actor === unrelated);
    for (const actor of actors) {
      const denied = row.deniedFor?.(actor);
      const allowed = actor.cookie && (row.allowedFor ? row.allowedFor(actor) : row.allSignedIn || row.staff.includes(actor.label as Staff) || (row.allMembers && actor.label.startsWith("collaborator"))
        || (row.grants?.[0] === actor.area && actor.level && row.grants?.slice(1).includes(actor.level)
          && (!row.additionalGrant || actor.extraGrants?.[row.additionalGrant] === "manage")));
      const operation = await row.prepare?.(fixture, records, actor);
      const call = (overrides?: Record<string, string>) => {
        const params: Record<string, string> = { tenantId: fixture.people.tenant, ...operation?.params, ...overrides };
        const path = row.path.replaceAll(/\[([^\]]+)\]/g, (_, segment: string) => {
          const key = segment.replace(/^\.\.\./, "");
          const value = params[key];
          if (!value) throw new Error(`Missing ${key} for ${row.path}`);
          return encodeURIComponent(value);
        });
        const url = new URL(path, origin);
        if (operation?.query) url.search = operation.query.toString();
        const headers = new Headers({ origin, "idempotency-key": randomUUID() });
        if (operation?.body !== undefined) headers.set("content-type", "application/json");
        if (actor.cookie) headers.set("cookie", actor.cookie);
        return handler(new NextRequest(url, {
          method: row.method, headers, body: JSON.stringify(operation?.body),
        }), { params: Promise.resolve(params) });
      };
      const before = !allowed && row.tables ? await snapshot(fixture, row.tables, row.denialAuditAction) : undefined;
      const response = await call();
      const content = await response.text();
      if (before !== undefined && row.tables) {
        expect(await snapshot(fixture, row.tables, row.denialAuditAction), `${actor.label} changed persisted rows`).toEqual(before);
      }
      expect(response.status, `${row.method} ${row.path}, ${actor.label}: ${content}`).toBe(actor.cookie ? allowed ? row.statusFor?.(actor) ?? row.status ?? 200 : denied ?? row.denied : row.signedOut ?? 401);
      const excluded = [...(operation?.excluded ?? [])];
      if (row.path.startsWith("/api/workspaces/[tenantId]")) excluded.push(fixture.people.other);
      for (const value of excluded) {
        expect(content, actor.label).not.toContain(value);
      }
      if (allowed) row.verify?.(content, records, actor);
      const probe = allowed && row.method === "GET" && row.foreign?.(records);
      if (probe) {
        const foreign = await call(probe.foreign);
        const missing = await call(probe.missing);
        expect(foreign.status, `${actor.label}: foreign record`).toBe(probe.status ?? 404);
        expect(foreign.status).toBe(missing.status);
        expect(await foreign.text()).toBe(await missing.text());
      }
    }
  }, 120_000);
}
