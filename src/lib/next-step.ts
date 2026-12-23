/** What can follow from a record. `label` is a key under `NextStep.actions`; the rest is the context the opened form starts with. */
export type NextStepLabel = "followUp" | "recordGift" | "thankYou" | "prepare" | "followUpTask" | "addEvent" | "addFundraiser" | "assignVolunteers" | "inviteToServe" | "addToProject" | "openDonor";
export type NextStepAction = { label: NextStepLabel } & (
  | { kind: "followUp"; person: { id: string; label: string }; what?: string; how?: "call" | "message" | "meet" }
  | { kind: "reminder"; what?: string }
  | { kind: "gift"; person: { id: string; label: string } }
  | { kind: "event"; project?: { id: string; name: string } }
  | { kind: "serve"; contactId: string; person: string; email: string; link: string; pickProject: boolean; initialProject?: string }
  | { kind: "fundraiser"; project?: { id: string; name: string } }
  | { kind: "volunteers" | "person"; href: string }
);

/**
 * The `?from=` a "Next step" link carries. Only a path inside the same ministry is followed back: never another site, another ministry or a
 * protocol-relative address. Anything else is ignored.
 */
export function returnPath(tenantId: string, from: unknown): string | null {
  if (typeof from !== "string" || from.length > 300 || !from.startsWith(`/workspaces/${tenantId}/`)) return null;
  return /^[A-Za-z0-9/_?=&.-]+$/.test(from) && !from.includes("..") && !from.includes("//") ? from : null;
}
export const withFrom = (href: string, from: string) => `${href}${href.includes("?") ? "&" : "?"}from=${encodeURIComponent(from)}`;
