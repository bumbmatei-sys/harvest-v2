// Where the composer goes back to when it was opened to fill a gap (an Auto-DM rule or a boost with no post to pick). The link carries only a short
// code from this fixed list, never an address, and unsaved work waits on this device in the meantime.
export type ComposeBack = { kind: "rule"; ruleId: string | null } | { kind: "ad" };

import { dropNameWithoutPerson, socialReturnName } from "../device-names";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseBack(value: string | null): ComposeBack | null {
  if (value === "ad") return { kind: "ad" };
  if (value === "rule") return { kind: "rule", ruleId: null };
  const id = value?.startsWith("rule.") ? value.slice(5) : "";
  return uuid.test(id) ? { kind: "rule", ruleId: id } : null;
}

export const composeHref = (tenantId: string, back: ComposeBack) =>
  `/workspaces/${tenantId}/social/compose?back=${back.kind === "ad" ? "ad" : back.ruleId ? `rule.${back.ruleId}` : "rule"}`;

export function backHref(tenantId: string, back: ComposeBack, postId?: string | null) {
  const base = `/workspaces/${tenantId}/social`;
  if (back.kind === "ad") return `${base}/ads/new?mode=boost`;
  const path = `${base}/auto-dm/${back.ruleId ?? "new"}`;
  return postId && uuid.test(postId) ? `${path}?post=${postId}` : path;
}

const target = (back: ComposeBack) => back.kind === "rule" ? back.ruleId ?? "new" : "ad";
function workKey(tenantId: string, person: string, back: ComposeBack) {
  dropNameWithoutPerson(() => sessionStorage, `harvest.social.return.${tenantId}.${target(back)}`);
  return socialReturnName(tenantId, person, target(back));
}

export function keepWork(tenantId: string, person: string, back: ComposeBack, work: unknown) {
  try { sessionStorage.setItem(workKey(tenantId, person, back), JSON.stringify(work)); } catch { /* storage unavailable: the composer still opens */ }
}
export function readWork<T>(tenantId: string, person: string, back: ComposeBack): T | null {
  try { const stored = sessionStorage.getItem(workKey(tenantId, person, back)); return stored ? JSON.parse(stored) as T : null; } catch { return null; }
}
export function dropWork(tenantId: string, person: string, back: ComposeBack) {
  try { sessionStorage.removeItem(workKey(tenantId, person, back)); } catch { /* nothing to drop */ }
}
