import type { PgTable } from "drizzle-orm/pg-core";
import { accessLevels, permissionArea, roleToken, type AccessArea, type AccessLevel } from "@/lib/access-areas";
import { can, type Permission } from "@/lib/permissions";
import type { Actor, setupRoleMatrix } from "./fixture";

export type MatrixFixture = Awaited<ReturnType<typeof setupRoleMatrix>>;
export type Staff = "owner" | "admin" | "member" | "viewer";
export const managers: Staff[] = ["owner", "admin"];
export const writers: Staff[] = [...managers, "member"];
export const readers: Staff[] = [...writers, "viewer"];
type Access = {
  staff: readonly Staff[];
  grants?: readonly [AccessArea, ...AccessLevel[]];
  additionalGrant?: AccessArea;
  denied: 403 | 404;
  deniedFor?: (actor: Actor) => 403 | 404 | undefined;
  allMembers?: boolean;
  allSignedIn?: boolean;
  /** Replaces the staff and grant rule for routes that authorize a second relationship, such as a community membership. */
  allowedFor?: (actor: Actor) => boolean;
  /** A route that is switched off before it reads the session answers signed-out callers with this status too. */
  signedOut?: number;
};

type Operation = {
  params?: Record<string, string>;
  query?: URLSearchParams;
  body?: unknown;
  excluded?: string[];
};

export type MatrixCase<Records> = Access & {
  path: string;
  status?: number;
  /** The success status for a permitted caller whose answer differs from `status`, such as a pending member's own record. */
  statusFor?: (actor: Actor) => number | undefined;
  scenario?: string;
  denialAuditAction?: string;
  prepare?: (fixture: MatrixFixture, records: Records, actor: Actor) => Operation | Promise<Operation>;
  verify?: (response: string, records: Records, actor: Actor) => void;
} & (
  {
    method: "GET" | "HEAD";
    tables?: readonly [PgTable, ...PgTable[]];
    foreign?: (records: Records) => { foreign: Record<string, string>; missing: Record<string, string>; status?: 200 | 404 };
  }
  | { method: "POST" | "PUT" | "PATCH" | "DELETE"; tables: readonly [PgTable, ...PgTable[]] }
);

export function areaCases<Records>(prefix: string, rows: MatrixCase<Records>[]) {
  return rows.map((row) => ({ ...row, path: `/api/workspaces/[tenantId]${prefix}${row.path}` }));
}

export const matrixKey = ({ method, path }: { method: string; path: string }) => `${method} ${path}`;

const staffRoles: Staff[] = ["owner", "admin", "member", "viewer"];
/**
 * The documented contract for a route guarded by one capability: the staff roles and collaborator grant levels that hold it
 * (the parity-tested rules in src/lib/permissions.ts), and the status the route returns to everyone else.
 */
export function permit(permission: Permission, denied: 403 | 404): Pick<Access, "staff" | "grants" | "denied" | "allMembers"> {
  const staff = staffRoles.filter((role) => can(role, permission));
  const area = permissionArea[permission];
  if (area === "workspace") return { staff, allMembers: true, denied };
  if (area === "owner_admin") return { staff, denied };
  const levels = accessLevels.filter((level) => can(roleToken("collaborator", { [area]: level }), permission));
  return { staff, grants: [area, ...levels] as readonly [AccessArea, ...AccessLevel[]], denied };
}
