import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sessions, users } from "../../src/db/schema";
import { listDevices, signOutDevices } from "../../src/server/account-devices";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  await fixture.db.insert(users).values(["device-a", "device-b"].map((id) => ({ id, name: id, email: `${id}@example.test` })));
}, 120_000);
afterAll(async () => { await fixture?.close(); });

async function session(userId: string, userAgent: string | null, expiresIn = 86_400_000) {
  const id = randomUUID();
  await fixture.db.insert(sessions).values({ id, token: randomUUID(), userId, userAgent, ipAddress: "203.0.113.7", expiresAt: new Date(Date.now() + expiresIn) });
  return id;
}

it("lists only the person's own live devices in plain words, without a token or an address, and signs out only their other ones", async () => {
  const here = await session("device-a", iphone), there = await session("device-a", mac), plain = await session("device-a", null);
  await session("device-a", mac, -1000);
  const theirs = await session("device-b", mac);
  const list = await listDevices(fixture.db, "device-a", here);
  expect(list.map((device) => device.id).sort()).toEqual([here, there, plain].sort());
  expect(list.find((device) => device.id === here)).toMatchObject({ current: true, system: "iPhone", browser: "Safari", handheld: true });
  expect(list.find((device) => device.id === there)).toMatchObject({ current: false, system: "Mac", browser: "Chrome", handheld: false });
  expect(JSON.stringify(list)).not.toContain("203.0.113.7");
  expect(Object.keys(list[0]).sort()).toEqual(["browser", "current", "handheld", "id", "lastUsed", "system"]);

  // Another person's session and this device are never signed out here.
  await signOutDevices(fixture.db, "device-a", here, { id: theirs });
  await signOutDevices(fixture.db, "device-a", here, { id: here });
  expect(await listDevices(fixture.db, "device-b", theirs)).toHaveLength(1);
  expect(await listDevices(fixture.db, "device-a", here)).toHaveLength(3);
  await signOutDevices(fixture.db, "device-a", here, { id: there });
  expect(await listDevices(fixture.db, "device-a", here)).toHaveLength(2);
  await signOutDevices(fixture.db, "device-a", here, { others: true });
  expect((await listDevices(fixture.db, "device-a", here)).map((device) => device.id)).toEqual([here]);
  expect(await listDevices(fixture.db, "device-b", theirs)).toHaveLength(1);
  await expect(signOutDevices(fixture.db, "device-a", here, {})).rejects.toMatchObject({ status: 400 });
});
