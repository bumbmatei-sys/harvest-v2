import { expect, it, vi } from "vitest";
import { noticeFeeds, noticeReads } from "@/lib/notice-cache";
import { signOut } from "@/lib/sign-out";

const held = () => { noticeReads.set("/api/workspaces/w/crm/notifications", {}); noticeFeeds.set("/api/workspaces/w/notifications", {}); };
const count = async () => 0;

it("sign-out empties the lists the bells read, so the next person on this device never sees them", async () => {
  held();
  await signOut(async () => ({ error: null }), { count });
  expect([noticeReads.size, noticeFeeds.size]).toEqual([0, 0]);
});

it("a sign-out that failed keeps them: the person is still signed in", async () => {
  held();
  await signOut(async () => ({ error: new Error("offline") }), { count });
  expect([noticeReads.size, noticeFeeds.size]).toEqual([1, 1]);
});

it("sign-out forgets the ministry names kept for the tab, so the next person in it never reads them", async () => {
  const kept: Record<string, string> = { "harvest-ministry-name:w": "Synthetic ministry", "harvest-other": "stays" };
  const sessionStorage = Object.assign(Object.create({ removeItem(key: string) { delete kept[key]; (sessionStorage as Record<string, unknown>)[key] = undefined; delete (sessionStorage as Record<string, unknown>)[key]; }, getItem: (key: string) => kept[key] ?? null }), kept) as Storage;
  vi.stubGlobal("window", { sessionStorage, localStorage: Object.create({ removeItem() {}, getItem: () => null }) });
  try { await signOut(async () => ({ error: null }), { count }); } finally { vi.unstubAllGlobals(); }
  expect(Object.keys(kept)).toEqual(["harvest-other"]);
});
