import { expect, it } from "vitest";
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
