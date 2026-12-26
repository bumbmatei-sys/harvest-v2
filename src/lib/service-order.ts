import { z } from "zod";

/** The order of a service (U03-15): parts with minutes; every time is computed from the start, never stored. */
export const partKinds = ["song", "reading", "message", "prayer", "other"] as const;
export type PartKind = typeof partKinds[number];
export const partInput = z.strictObject({
  kind: z.enum(partKinds), title: z.string().trim().min(1).max(120), minutes: z.int().min(0).max(600), who: z.string().trim().max(120).default(""),
  roleId: z.uuid().nullable().default(null), songKey: z.string().trim().min(1).max(8).nullable().default(null),
  note: z.string().trim().max(2000).default(""), noteShared: z.boolean().default(false),
  /** Sheet music or slides from the ministry's Files; the team reads it in Harvest after Share. */
  fileId: z.uuid().nullable().default(null),
});
export type ServicePart = z.infer<typeof partInput>;
export const serviceInput = z.strictObject({
  version: z.int().min(1), title: z.string().trim().min(1).max(120), startsAt: z.iso.datetime({ offset: true }),
  arriveMinutes: z.int().min(0).max(600).nullable(), parts: z.array(partInput).max(100),
});
export const newServiceInput = z.strictObject({
  title: z.string().trim().min(1).max(120), startsAt: z.iso.datetime({ offset: true }),
  /** Where the order starts from: nothing, a saved order, or an earlier service. */
  from: z.union([z.strictObject({ orderId: z.uuid() }), z.strictObject({ serviceId: z.uuid() })]).nullable().default(null),
});
export const newOrderInput = z.strictObject({ name: z.string().trim().min(1).max(120), serviceId: z.uuid() });

/** When each part starts, and when the service ends. */
export function partTimes(startsAt: string | Date, parts: readonly { minutes: number }[]): { starts: Date[]; ends: Date } {
  let at = new Date(startsAt).getTime();
  const starts = parts.map((part) => { const start = new Date(at); at += part.minutes * 60_000; return start; });
  return { starts, ends: new Date(at) };
}
