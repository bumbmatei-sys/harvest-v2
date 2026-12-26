import { describe, expect, it } from "vitest";
import { forgetStored, notePerson } from "../../src/lib/sign-out-keys";

const storage = () => {
  const held = new Map<string, string>();
  return { held, getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value), removeItem: (key: string) => void held.delete(key),
    key: (index: number) => [...held.keys()][index] ?? null, get length() { return held.size; } };
};
const fill = () => {
  const local = storage(), tab = storage();
  for (const key of ["ads-create-draft:t", "harvest:crm-forms:t", "harvest-page-unsaved:t:p", "harvest-brand-theme"]) local.setItem(key, "x");
  for (const key of ["harvest.social.return.t.ad", "harvest-chat-drafts:p:c", "harvest.note.draft", "harvest-invitation"]) tab.setItem(key, "x");
  return { local, tab };
};

describe("what goes when the person on this device changes", () => {
  it("removes everything personal and keeps the device's own choices", () => {
    const stores = fill();
    forgetStored(stores);
    expect([...stores.local.held.keys()]).toEqual(["harvest-brand-theme"]);
    expect([...stores.tab.held.keys()]).toEqual(["harvest-invitation"]);
  });
  it("keeps it all for the same person, also after their session ended, and drops it for the next one", () => {
    const stores = fill();
    expect(notePerson("first", stores)).toBe(false);
    expect(notePerson("first", stores)).toBe(false);
    expect(stores.local.getItem("ads-create-draft:t")).toBe("x");
    expect(notePerson("second", stores)).toBe(true);
    expect(stores.local.getItem("ads-create-draft:t")).toBeNull();
    expect(stores.tab.getItem("harvest-chat-drafts:p:c")).toBeNull();
  });
  it("drops a tab's own things even when another tab already noted the new person", () => {
    const stores = fill();
    notePerson("first", stores);
    stores.local.setItem("harvest-device-person", "second");
    expect(notePerson("second", stores)).toBe(true);
    expect(stores.tab.getItem("harvest.note.draft")).toBeNull();
  });
});
