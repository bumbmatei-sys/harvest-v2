/**
 * Reading-plan parts finished without a connection. They are kept on this device, under the reader's own Bible key (so sign-out and another person's
 * sign-in remove them), and sent when the connection returns or a plan is next opened. Only ids are kept.
 */
import { heldFetch } from "@/lib/session-held";
import { bibleDeviceKey, deviceStorage, type DeviceStorage } from "./device-store";

export type PendingPart = { plan: string; day: string | number; part: string };
export type PartAnswer = { state: "saved"; done: number[] } | { state: "later" | "refused" };
const keyOf = (owner: string) => `${bibleDeviceKey(owner)}:plan-progress`;
const same = (a: PendingPart, b: PendingPart) => a.plan === b.plan && a.day === b.day && a.part === b.part;

export function pendingParts(owner: string, storage: DeviceStorage | null = deviceStorage()): PendingPart[] {
  try { const kept: unknown = JSON.parse(storage?.getItem(keyOf(owner)) ?? "[]"); return Array.isArray(kept) ? kept as PendingPart[] : []; } catch { return []; }
}
function store(owner: string, parts: PendingPart[], storage: DeviceStorage | null) {
  try { if (parts.length) storage?.setItem(keyOf(owner), JSON.stringify(parts)); else storage?.removeItem(keyOf(owner)); } catch { /* blocked or full: kept only while the page is open */ }
}
export function keepPart(owner: string, item: PendingPart, storage: DeviceStorage | null = deviceStorage()) {
  store(owner, [...pendingParts(owner, storage).filter((kept) => !same(kept, item)), item], storage);
}
export function dropPart(owner: string, item: PendingPart, storage: DeviceStorage | null = deviceStorage()) {
  store(owner, pendingParts(owner, storage).filter((kept) => !same(kept, item)), storage);
}

/** One save. "later": no usable answer, so it is kept; "refused": the server will not take it (the plan or day is gone). */
export async function sendPart(item: PendingPart): Promise<PartAnswer> {
  try {
    const { response } = await heldFetch(`/api/account/reading-plans/${item.plan}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ day: item.day, part: item.part, read: true }) }, true);
    if (response.ok) return { state: "saved", done: ((await response.json()) as { done: number[] }).done };
    return { state: [400, 404, 409, 422].includes(response.status) ? "refused" : "later" };
  } catch { return { state: "later" }; }
}

let sending: Promise<void> = Promise.resolve();
/** Sends what this person's device still keeps, one at a time; `answered` hears each one the server took. */
export function sendKept(owner: string, answered: (item: PendingPart, done: number[]) => void) {
  sending = sending.then(async () => {
    for (const item of pendingParts(owner)) {
      const result = await sendPart(item);
      if (result.state === "later") return;
      dropPart(owner, item);
      if (result.state === "saved") answered(item, result.done);
    }
  }).catch(() => undefined);
  return sending;
}
