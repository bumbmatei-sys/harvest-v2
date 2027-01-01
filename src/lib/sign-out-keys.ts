/**
 * What this browser keeps that belongs to one person, and the one rule for when it goes (docs/plans/while-working.md): signing out, deleting the
 * account, and another person signing in. A session that merely ends keeps it, for the same person to come back to. Preferences of the device (theme,
 * list or grid) stay.
 */
import { firstRunEmailKey, firstRunKey } from "./first-run-storage";
import { forgetRemembered } from "./scroll-memory";

export const unsavedPagePrefix = "harvest-page-unsaved:";
/** Kept until removed: a page builder's unsaved blocks, an unfinished ad, starred forms, who a new project was drafted for. */
const kept = [unsavedPagePrefix, "ads-create-draft:", "harvest:crm-forms:", "harvest:draft-person:"];
/** Tab storage: the name of each ministry opened here, kept to tell a removed person which one. It goes with the session. */
export const ministryNamePrefix = "harvest-ministry-name:";
/** Kept in one tab: a reply or post set aside, chat drafts, where to go back to, a half made choice. */
const inTab = [...kept, "harvest.social.return.", "harvest-chat-drafts:", "harvest-bio-return:", "harvest:blog-connect:", "harvest-catalog-refused:", "harvest:people-features:"];
/** One entry each, removed by name. */
// "harvest.note.draft" is no longer written; an entry left from before is still removed.
const single = ["harvest.note.draft", firstRunKey, firstRunEmailKey];
const personKey = "harvest-device-person", tabPersonKey = "harvest-tab-person";
type Stored = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

function drop(storage: Stored, prefixes: string[]) {
  const doomed: string[] = [];
  for (let index = 0; index < storage.length; index++) { const name = storage.key(index); if (name && prefixes.some((prefix) => name.startsWith(prefix))) doomed.push(name); }
  doomed.forEach((name) => storage.removeItem(name));
}
const stores = (): { local: Stored | null; tab: Stored | null } => {
  try { return typeof window === "undefined" ? { local: null, tab: null } : { local: window.localStorage, tab: window.sessionStorage }; } catch { return { local: null, tab: null }; }
};

/** Everything personal in this browser's storage. Never throws. */
export function forgetStored({ local, tab } = stores()) {
  try { if (local) { drop(local, kept); forgetRemembered(local); } } catch { /* blocked storage */ }
  // By the store's own keys, as the ministry names are kept.
  try { if (tab) forgetMinistryNames(tab as Storage); } catch { /* blocked storage */ }
  try { if (tab) { single.forEach((name) => tab.removeItem(name)); drop(tab, inTab); forgetRemembered(tab); } } catch { /* blocked storage */ }
}

/** Notes who is signed in here. True when this browser last held somebody else's things, which are then gone. Never throws. */
export function notePerson(id: string, { local, tab } = stores()): boolean {
  try {
    const before = [local?.getItem(personKey), tab?.getItem(tabPersonKey)].some((who) => who && who !== id);
    if (before) forgetStored({ local, tab });
    local?.setItem(personKey, id); tab?.setItem(tabPersonKey, id);
    return before;
  } catch { return false; }
}

export function forgetMinistryNames(storage: Storage) {
  for (const key of Object.keys(storage)) if (key.startsWith(ministryNamePrefix)) storage.removeItem(key);
}
