/**
 * Names in the browser's storage for unfinished words. Each carries the id of the person the page was drawn for, so words written from a tab left
 * open are never read under somebody else's name. The clean-up in `sign-out-keys.ts` is a second lock, by the same beginnings.
 */
export const adDraftName = (tenantId: string, person: string) => `ads-create-draft:${tenantId}:${person}`;
export const socialReturnName = (tenantId: string, person: string, target: string) => `harvest.social.return.${tenantId}.${target}.${person}`;

/** An earlier name without a person: whose words they are is not known, so they are removed unread. */
export function dropNameWithoutPerson(storage: () => Storage, name: string) {
  try { storage().removeItem(name); } catch { /* blocked storage */ }
}
