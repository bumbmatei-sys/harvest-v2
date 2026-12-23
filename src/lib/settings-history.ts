/**
 * The Settings pop-up's own history entries. Its place is in the address (`?settings=…`), so Back steps through it: screen, section, list (phones),
 * closed, and only then leaves the page. The entries it pushed are remembered in history.state, so closing from the screen goes back over them.
 */
export const settingsStackKey = "harvestSettings";

/** The keys under `key`, the closed page excluded: what Back passes through. A phone has the list below every section. */
export function settingsChain(key: string, phone: boolean, home: string): string[] {
  if (key === home) return [home];
  const parts = key.split("/"), keys = parts.map((_, at) => parts.slice(0, at + 1).join("/"));
  return phone ? [home, ...keys] : keys;
}

/** What writing `next` does to the entries already pushed (`stack`, deepest last). */
export function settingsStep(stack: readonly string[], next: string | null, phone: boolean, home: string):
  { kind: "push"; keys: string[] } | { kind: "replace"; key: string | null } | { kind: "back"; count: number; rest: string[] } {
  if (next === null) return stack.length ? { kind: "back", count: stack.length, rest: [] } : { kind: "replace", key: null };
  if (!stack.length) return { kind: "push", keys: settingsChain(next, phone, home) };
  const at = stack.lastIndexOf(next);
  if (at >= 0) return at === stack.length - 1 ? { kind: "replace", key: next } : { kind: "back", count: stack.length - 1 - at, rest: stack.slice(0, at + 1) };
  return settingsChain(next, phone, home).length > settingsChain(stack.at(-1)!, phone, home).length ? { kind: "push", keys: [next] } : { kind: "replace", key: next };
}
