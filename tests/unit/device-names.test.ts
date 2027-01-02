import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { adDraftName, socialReturnName } from "../../src/lib/device-names";
import { keepWork, readWork } from "../../src/lib/social/compose-return";
import { firstRunEmailMs, keepTypedEmail, typedEmail } from "../../src/lib/first-run-storage";
import { otpPolicy } from "../../src/server/auth-otp-hash";

/**
 * Every place the app writes to the browser's storage. One that can hold words carries the person's id in its name (`person`: the text in the source
 * that puts it there). Anything else says here why it needs none. A new place fails the test until it is one or the other.
 */
type Entry = { person: string } | { without: string };
const places: Record<string, Entry> = {
  "components/ads/ad-wizard.tsx adDraftName(tenant, person)": { person: "`ads-create-draft:${tenantId}:${person}`" },
  "lib/social/compose-return.ts workKey(tenantId, person, back)": { person: "socialReturnName(tenantId, person, target(back))" },
  "components/link-in-bio/unsaved-blocks.ts key(workspace, person)": { person: "key(workspace, person)" },
  "components/communities/chat/chat-layout.tsx draftKey": { person: "`harvest-chat-drafts:${me}:${slug}`" },
  "components/communities/chat/chat-layout.tsx retryKey": { person: "`${draftKey}:retries`" },
  "lib/bible/device-personal.ts storageKey": { person: "bibleDeviceKey(owner)" },
  "lib/phone-memory.ts toolKey(user, mode)": { person: "toolKey(user, mode)" },
  "lib/offline-files.ts cacheName(user)": { person: "`${prefix}${user}`" },
  "lib/event-checkin/idb-store.ts CHECKIN_DB": { without: "Rows are sealed to one person and ministry, and wiped when another opens the queue." },
  "lib/first-run-storage.ts firstRunEmailKey": { without: "The address asking for a code, before there is an owner: this tab only, for the life of the code, gone at sign-in, sign-out and another address." },
  "components/onboarding/first-run.tsx firstRunKey": { without: "Typed words are kept only once there is an owner, and read only by that owner." },
  "components/settings/screens/ministry-screens.tsx left": { without: "Which switches are on: no words." },
  "components/remember-ministry.tsx ministryNameKey(tenantId)": { without: "The open ministry's own name, in this tab only, to say which one a removed person was in." },
  "components/scroll-memory.tsx STORAGE_KEY": { without: "Addresses and positions, in this tab only, forgotten when the person changes." },
  "lib/remembered-view.ts `hv:view:${key}`": { without: "A list's filters, in this tab only, forgotten when the person changes." },
  "lib/bible/reading-place.ts KEY": { without: "Reading addresses and positions." },
  "components/catalog/catalog-editor.tsx refusedKey(created.data.id, viewer)": { person: "`harvest-catalog-refused:${id}:${person}`" },
  "components/catalog/unpublished-sales.ts key(where)": { person: "`${unsavedPagePrefix}sales:${person}:`" },
  "components/communities/community-return.ts communityReturnKey(slug)": { without: "An address to go back to." },
  "components/link-in-bio/bio-editor.tsx returnKey": { without: "A block's id." },
  "components/blog/use-blog-connect.ts key(tenantId)": { without: "A connection attempt's ids and time." },
  "components/campaigns/start-campaign.tsx draftPersonKey(response.data.id)": { without: "A person's id." },
  "lib/form-prefs.ts prefsKey(tenantId)": { without: "Form ids and times." },
  "lib/unified-nav-memory.ts lastSectionKey(tenantId)": { without: "A section of the app." },
  "lib/offline-files.ts offlineOwnerKey": { without: "A person's id." },
  "lib/sign-out-keys.ts personKey": { without: "A person's id." },
  "lib/sign-out-keys.ts tabPersonKey": { without: "A person's id." },
  "lib/scroll-memory.ts USER_KEY": { without: "A short mark of who is signed in." },
  "lib/workspace-invitation-token.ts invitationTokenKey": { without: "An invitation link's token, not words." },
  "lib/shell-mode.ts modeStorageKey": { without: "A device preference." },
  "lib/theme.ts 'harvest-brand-theme'": { without: "A device preference." },
  "lib/theme.ts \"harvest-brand-theme\"": { without: "A device preference." },
  "components/theme-controls.tsx key": { without: "A device preference." },
  "components/files/files-table.tsx viewKey": { without: "A device preference: list or grid." },
  "components/docs/doc-editor.tsx collapsedKey": { without: "A device preference: the page list open or closed." },
  "hooks/use-drawn-rows.ts name(key)": { without: "How many rows of a list are drawn, in this tab only: a number, under the list's address and filters." },
  "hooks/use-dictation.ts dictationNoteKey": { without: "That a note about dictation was shown." },
};

const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? sources(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);
/** The first argument of a write, up to its comma or closing bracket. */
function firstArgument(text: string, from: number) {
  let depth = 0;
  for (let at = from; at < text.length; at++) {
    const letter = text[at];
    if ("([{".includes(letter)) depth++;
    else if (")]}".includes(letter)) { if (!depth) return text.slice(from, at).trim(); depth--; } else if (letter === "," && !depth) return text.slice(from, at).trim();
  }
  return "";
}
const files = sources("src").map((file) => [file.slice(4), readFileSync(file, "utf8")] as const);
const found = new Map<string, string>();
// A write is a call, or storage written as if it were a plain object.
const calls = /(?:\.setItem|indexedDB\.open|caches\.open)\(/g, brackets = /\b(?:local|session)Storage\[([^\]]+)\]\s*=(?!=)/g;
const writes = (file: string, text: string) => [...[...text.matchAll(calls)].map((match) => `${file} ${firstArgument(text, match.index + match[0].length)}`), ...[...text.matchAll(brackets)].map((match) => `${file} ${match[1]}`)];
for (const [file, text] of files) for (const place of writes(file, text)) found.set(place, text);

it("knows every place that writes to the browser's storage", () => {
  expect([...found.keys()].sort()).toEqual(Object.keys(places).sort());
});

it("sees storage written through brackets too", () => {
  expect(writes("a.ts", 'localStorage["x"] = text; sessionStorage[name]=value; if (localStorage["y"] === "z") return;')).toEqual(['a.ts "x"', "a.ts name"]);
});

it("keeps the typed address only as long as a code lives", () => {
  const stored = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (name: string) => stored.get(name) ?? null, setItem: (name: string, value: string) => void stored.set(name, value), removeItem: (name: string) => void stored.delete(name) });
  expect(firstRunEmailMs).toBe(otpPolicy.expiresIn * 1000);
  keepTypedEmail("ana@example.test", 1_000);
  expect(typedEmail(1_000 + firstRunEmailMs - 1)).toBe("ana@example.test");
  expect(typedEmail(1_000 + firstRunEmailMs)).toBe("");
  expect(stored.size).toBe(0);
  keepTypedEmail("ana@example.test", 1_000);
  keepTypedEmail("", 1_000);
  expect(stored.size).toBe(0);
});

it("has the person in every name that can hold words", () => {
  const everything = files.map(([, text]) => text).join("\n");
  for (const [place, entry] of Object.entries(places)) if ("person" in entry) expect(everything, place).toContain(entry.person);
  expect([adDraftName("t", "ana"), socialReturnName("t", "ana", "ad")].every((name) => name.includes("ana"))).toBe(true);
});

afterEach(() => vi.unstubAllGlobals());
it("never shows one person's set-aside work to another, and drops what has no owner", () => {
  const stored = new Map<string, string>([["harvest.social.return.t.ad", "\"left from before\""]]);
  vi.stubGlobal("sessionStorage", { getItem: (name: string) => stored.get(name) ?? null, setItem: (name: string, value: string) => void stored.set(name, value), removeItem: (name: string) => void stored.delete(name) });
  expect(readWork("t", "ben", { kind: "ad" })).toBeNull();
  expect(stored.size).toBe(0);
  keepWork("t", "ana", { kind: "ad" }, "Ana's words");
  expect(readWork("t", "ben", { kind: "ad" })).toBeNull();
  expect(readWork("t", "ana", { kind: "ad" })).toBe("Ana's words");
});
