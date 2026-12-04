/**
 * The shared side pane (Phase 0 S5): one right-hand pane in the AppShell that any page can open a registered view in. The open view lives in the
 * address (`?pane=<view>` or `?pane=<view>.<id>`), so it survives a reload and Back closes it. Views are a closed, typed list: an unknown view,
 * a malformed id or a view behind a closed switch reads as "no pane" (fail closed). Data and permissions stay with each view's module: a view
 * only shows what that module's own page shows, through the same service.
 */
export const sidePaneParam = "pane";

export const sidePaneViews = {
  /** CRM person summary (CRM People); reads the record through the CRM contact service (contacts:read). */
  person: { id: "uuid" },
  /** Campaign summary (Campaigns); reads through the campaign service (campaigns:read). */
  campaign: { id: "uuid" },
  /** The assistant (S6). Hidden behind the server-side assistant switch until it really works. */
  assistant: { id: "none", switch: "assistant" },
} as const satisfies Record<string, { id: "uuid" | "none"; switch?: "assistant" }>;

export type SidePaneView = keyof typeof sidePaneViews;
export type SidePaneTarget = { view: SidePaneView; id?: string };
/** Which switch-gated views this viewer may open (decided on the server). */
export type SidePaneSwitches = { assistant: boolean };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isView = (value: string): value is SidePaneView => Object.hasOwn(sidePaneViews, value);

/** Reads the pane parameter; null for anything that is not a known, allowed view with a valid id. */
export function parseSidePane(value: string | null | undefined, switches: SidePaneSwitches): SidePaneTarget | null {
  if (!value || value.length > 80) return null;
  const dot = value.indexOf(".");
  const view = dot === -1 ? value : value.slice(0, dot), id = dot === -1 ? undefined : value.slice(dot + 1);
  if (!isView(view)) return null;
  const spec: { id: "uuid" | "none"; switch?: "assistant" } = sidePaneViews[view];
  if (spec.switch && !switches[spec.switch]) return null;
  if (spec.id === "none") return id === undefined ? { view } : null;
  return id !== undefined && uuid.test(id) ? { view, id: id.toLowerCase() } : null;
}

export function formatSidePane(target: SidePaneTarget): string {
  return target.id ? `${target.view}.${target.id}` : target.view;
}

/** The same address with the pane set (or removed with null); the path, the other parameters and the hash are kept. */
export function withSidePane(href: string, target: SidePaneTarget | null): string {
  const url = new URL(href, "http://pane.invalid");
  if (target) url.searchParams.set(sidePaneParam, formatSidePane(target));
  else url.searchParams.delete(sidePaneParam);
  const search = url.searchParams.toString();
  return `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
}

export function sameSidePane(a: SidePaneTarget | null, b: SidePaneTarget | null) {
  return a?.view === b?.view && a?.id === b?.id;
}
