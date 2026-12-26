// The team's side: a member sees and changes their own, owners and admins everybody's (row security, 0410).
import { and, asc, count, desc, eq, gt, lte, ne, or } from "drizzle-orm";
import { z } from "zod";
import { daysOffInput, kindInput, memberInput, moveInput, slotsInput, type BookingKind, type BookingOverview, type BookingTab, type DaysOff, type MemberSettings,
  type PublicSlots, type TeamBooking, type TeamBookingDetail } from "../../lib/booking";
import type { Database, Transaction } from "../../db/client";
import { auditLogs, bioPages, bookingDaysOff, bookingKinds, bookingMembers, bookings, users, workspaceMembers, workspaces } from "../../db/schema";
import { message } from "../../i18n/messages";
import { parseRoleToken } from "../../lib/access-areas";
import { AccessError } from "../permissions";
import { withTenant } from "../tenancy";
import { unseal } from "./crypto";
import { bookingKey, bookingScreensOpen } from "./mode";
import { freeSlots } from "./slots";

const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const recordId = (value: string) => { if (!z.uuid().safeParse(value).success) throw missing(); return value; };
/** No day is free until the member says so. */
const noHours = () => [0, 1, 2, 3, 4, 5, 6].map(() => []);

type Scope = { tx: Transaction; tenant: string; all: boolean };
const isGuest = (role: string) => ["guest", "campaign_guest"].includes(parseRoleToken(role).role);
function team<T>(db: Database, userId: string, tenantId: string, run: (scope: Scope) => Promise<T>) {
  if (!bookingScreensOpen()) throw missing();
  return withTenant(db, userId, tenantId, "workspace:read", (tx, tenant, role) => {
    // A guest may read the ministry's name, which is all "workspace:read" means for them: meetings, and the people who book them, are not theirs.
    if (isGuest(role)) throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
    return run({ tx, tenant, all: role === "owner" || role === "admin" });
  });
}
const audit = (tx: Transaction, tenant: string, actor: string, action: string, target: string) => tx.insert(auditLogs).values({ tenantId: tenant, actorId: actor, action, targetId: target, metadata: {} });
/** The exclusion constraint's refusal: somebody has that time. */
const overlaps = (error: unknown) => [error, (error as { cause?: unknown })?.cause].some((e) => (e as { code?: string })?.code === "23P01");

async function mine({ tx, tenant }: Scope, userId: string): Promise<MemberSettings> {
  const [row] = await tx.select().from(bookingMembers).where(and(eq(bookingMembers.tenantId, tenant), eq(bookingMembers.userId, userId)));
  if (row) return { offered: row.offered, timeZone: row.timeZone, hours: row.hours, hideBusy: row.hideBusy, videoProvider: row.videoProvider, videoLink: row.videoLink, waitingRoomSeen: row.waitingRoomSeen };
  // The ministry's zone to start with; "UTC" is what a ministry that never chose has, so it counts as not known.
  const [ministry] = await tx.select({ timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenant));
  return { offered: false, timeZone: ministry && ministry.timeZone !== "UTC" ? ministry.timeZone : "", hours: noHours(), hideBusy: true, videoProvider: null, videoLink: null, waitingRoomSeen: false };
}
const kindColumns = { id: bookingKinds.id, hostUserId: bookingKinds.hostUserId, hostName: users.name, name: bookingKinds.name, minutes: bookingKinds.minutes, place: bookingKinds.place,
  address: bookingKinds.address, directions: bookingKinds.directions, breakMinutes: bookingKinds.breakMinutes, noticeHours: bookingKinds.noticeHours, maxPerDay: bookingKinds.maxPerDay,
  emailBooked: bookingKinds.emailBooked, emailDayBefore: bookingKinds.emailDayBefore, emailHourBefore: bookingKinds.emailHourBefore, active: bookingKinds.active };
const kindRows = ({ tx, tenant }: Scope, id?: string) => tx.select(kindColumns).from(bookingKinds).innerJoin(users, eq(users.id, bookingKinds.hostUserId))
  .where(and(eq(bookingKinds.tenantId, tenant), id ? eq(bookingKinds.id, id) : undefined)).orderBy(asc(bookingKinds.createdAt)) as unknown as Promise<BookingKind[]>;

async function overview(scope: Scope, userId: string): Promise<BookingOverview> {
  const { tx, tenant, all } = scope;
  const [me] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId));
  const daysOff = await tx.select({ id: bookingDaysOff.id, from: bookingDaysOff.fromDay, to: bookingDaysOff.toDay, label: bookingDaysOff.label }).from(bookingDaysOff)
    .where(and(eq(bookingDaysOff.tenantId, tenant), eq(bookingDaysOff.userId, userId))).orderBy(asc(bookingDaysOff.fromDay));
  const [{ coming }] = await tx.select({ coming: count() }).from(bookings).where(and(eq(bookings.tenantId, tenant), eq(bookings.status, "booked"), gt(bookings.endsAt, new Date())));
  const [page] = await tx.select({ handle: bioPages.handle }).from(bioPages).where(and(eq(bioPages.tenantId, tenant), eq(bioPages.status, "published")));
  return { me: { ...await mine(scope, userId), userId, name: me?.name ?? "" }, daysOff, kinds: await kindRows(scope), coming, manageAll: all,
    publicPath: page ? `/@${page.handle}` : null, visitorsOpen: bookingKey() !== null };
}
export async function bookingOverview(db: Database, userId: string, tenantId: string): Promise<BookingOverview> {
  return team(db, userId, tenantId, (scope) => overview(scope, userId));
}
export async function saveMySettings(db: Database, userId: string, tenantId: string, raw: unknown): Promise<BookingOverview> {
  // Membership is asked before anything sent is read, here and below.
  return team(db, userId, tenantId, async (scope) => {
    const input = memberInput.parse(raw);
    const bad = () => new AccessError(400, message("Errors.somethingWentWrongPleaseTryAgain"));
    // Times are offered to visitors only in a zone that is known.
    if (input.timeZone) { try { new Intl.DateTimeFormat("en-US", { timeZone: input.timeZone }); } catch { throw bad(); } } else if (input.offered) throw bad();
    await scope.tx.insert(bookingMembers).values({ ...input, tenantId: scope.tenant, userId })
      .onConflictDoUpdate({ target: [bookingMembers.tenantId, bookingMembers.userId], set: input });
    await audit(scope.tx, scope.tenant, userId, "booking.settings", userId);
    return overview(scope, userId);
  });
}
export async function addDaysOff(db: Database, userId: string, tenantId: string, raw: unknown): Promise<DaysOff> {
  return team(db, userId, tenantId, async ({ tx, tenant }) => {
    const input = daysOffInput.parse(raw);
    const [row] = await tx.insert(bookingDaysOff).values({ tenantId: tenant, userId, fromDay: input.from, toDay: input.to, label: input.label }).returning();
    return { id: row.id, from: row.fromDay, to: row.toDay, label: row.label };
  });
}
export async function removeDaysOff(db: Database, userId: string, tenantId: string, id: string): Promise<void> {
  await team(db, userId, tenantId, async ({ tx, tenant }) => {
    const rows = await tx.delete(bookingDaysOff).where(and(eq(bookingDaysOff.tenantId, tenant), eq(bookingDaysOff.id, recordId(id)))).returning({ id: bookingDaysOff.id });
    if (!rows.length) throw missing();
  });
}
export async function createKind(db: Database, userId: string, tenantId: string, raw: unknown): Promise<BookingKind> {
  return team(db, userId, tenantId, async (scope) => {
    const input = kindInput.parse(raw);
    const [row] = await scope.tx.insert(bookingKinds).values({ ...input, tenantId: scope.tenant, hostUserId: userId }).returning({ id: bookingKinds.id });
    await audit(scope.tx, scope.tenant, userId, "booking.kind_create", row.id);
    return (await kindRows(scope, row.id))[0];
  });
}
export async function updateKind(db: Database, userId: string, tenantId: string, id: string, raw: unknown): Promise<BookingKind> {
  return team(db, userId, tenantId, async (scope) => {
    const input = kindInput.parse(raw);
    const rows = await scope.tx.update(bookingKinds).set(input).where(and(eq(bookingKinds.tenantId, scope.tenant), eq(bookingKinds.id, recordId(id)))).returning({ id: bookingKinds.id });
    if (!rows.length) throw missing();
    await audit(scope.tx, scope.tenant, userId, "booking.kind_update", id);
    return (await kindRows(scope, id))[0];
  });
}
export async function deleteKind(db: Database, userId: string, tenantId: string, id: string): Promise<void> {
  await team(db, userId, tenantId, async ({ tx, tenant }) => {
    const rows = await tx.delete(bookingKinds).where(and(eq(bookingKinds.tenantId, tenant), eq(bookingKinds.id, recordId(id)))).returning({ id: bookingKinds.id });
    if (!rows.length) throw missing();
    await audit(tx, tenant, userId, "booking.kind_delete", id);
  });
}

const listed = { id: bookings.id, kind: bookings.kindName, place: bookings.place, hostUserId: bookings.hostUserId, hostName: users.name, name: bookings.name, startsAt: bookings.startsAt, endsAt: bookings.endsAt, status: bookings.status };
type Listed = { id: string; kind: string; place: TeamBooking["place"]; hostUserId: string | null; hostName: string | null; name: string; startsAt: Date; endsAt: Date; status: string };
const shown = (row: Listed): TeamBooking => ({ id: row.id, kind: row.kind, place: row.place, hostUserId: row.hostUserId ?? "", hostName: row.hostName ?? "", name: row.name,
  startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), status: row.status === "cancelled" ? "cancelled" : "booked" });

export async function listBookings(db: Database, userId: string, tenantId: string, tab: BookingTab): Promise<{ items: TeamBooking[] }> {
  const which = z.enum(["coming", "past", "cancelled"]).parse(tab);
  return team(db, userId, tenantId, async ({ tx, tenant }) => {
    const rows = await tx.select(listed).from(bookings).leftJoin(users, eq(users.id, bookings.hostUserId)).where(and(eq(bookings.tenantId, tenant),
      which === "cancelled" ? eq(bookings.status, "cancelled") : and(eq(bookings.status, "booked"), which === "coming" ? gt(bookings.endsAt, new Date()) : lte(bookings.endsAt, new Date()))))
      .orderBy(which === "coming" ? asc(bookings.startsAt) : desc(bookings.startsAt)).limit(200);
    return { items: rows.map(shown) };
  });
}

async function one({ tx, tenant }: Scope, userId: string, id: string): Promise<TeamBookingDetail & { row: typeof bookings.$inferSelect }> {
  const [found] = await tx.select({ row: bookings, hostName: users.name }).from(bookings).leftJoin(users, eq(users.id, bookings.hostUserId))
    .where(and(eq(bookings.tenantId, tenant), eq(bookings.id, recordId(id)), ne(bookings.status, "held")));
  if (!found) throw missing();
  const { row } = found;
  // Sealed under the booking key; without it (visitors off) there are no bookings to read.
  const key = bookingKey(), open = (value: string | null) => key ? unseal(key, value) : null;
  return { ...shown({ ...row, kind: row.kindName, hostName: found.hostName }), email: open(row.emailSealed), phone: open(row.phoneSealed), note: row.note, contactId: row.contactId,
    canChange: row.status === "booked" && row.endsAt > new Date(), needsHost: row.hostUserId === null && row.status === "booked", row };
}
const detail = async (scope: Scope, userId: string, id: string): Promise<TeamBookingDetail> => { const { row, ...rest } = await one(scope, userId, id); void row; return rest; };
export async function getBooking(db: Database, userId: string, tenantId: string, id: string): Promise<TeamBookingDetail> {
  return team(db, userId, tenantId, (scope) => detail(scope, userId, id));
}
export async function teamSlots(db: Database, userId: string, tenantId: string, id: string, query: unknown): Promise<PublicSlots> {
  return team(db, userId, tenantId, async (scope) => {
    const input = slotsInput.omit({ kind: true }).parse(query);
    const { row } = await one(scope, userId, id);
    if (!row.hostUserId) return { slots: [] };
    const settings = await mine(scope, row.hostUserId);
    const busy = (await scope.tx.select({ id: bookings.id, from: bookings.startsAt, to: bookings.busyUntil }).from(bookings)
      .where(and(eq(bookings.tenantId, scope.tenant), eq(bookings.hostUserId, row.hostUserId), ne(bookings.status, "cancelled"), gt(bookings.endsAt, new Date()), or(eq(bookings.status, "booked"), gt(bookings.holdExpiresAt, new Date())))))
      .map((b) => ({ id: b.id, from: b.from.toISOString(), to: b.to!.toISOString(), kind: null, here: true }));
    const days = await scope.tx.select({ from: bookingDaysOff.fromDay, to: bookingDaysOff.toDay }).from(bookingDaysOff)
      .where(and(eq(bookingDaysOff.tenantId, scope.tenant), eq(bookingDaysOff.userId, row.hostUserId)));
    // The team may move at short notice and past a day's usual number.
    return { slots: freeSlots({ ...settings, daysOff: days, busy }, { id: row.kindId ?? row.id, minutes: row.minutes, breakMinutes: row.breakMinutes, noticeHours: 0, maxPerDay: 1_000 },
      input.from, input.days, input.timeZone, Date.now(), row.id) };
  });
}
async function changeBooking(db: Database, userId: string, tenantId: string, id: string, action: string, set: (row: typeof bookings.$inferSelect) => Partial<typeof bookings.$inferInsert>) {
  try {
    return await team(db, userId, tenantId, async (scope) => {
      const found = await one(scope, userId, id);
      if (!found.canChange) throw missing();
      await scope.tx.update(bookings).set(set(found.row)).where(and(eq(bookings.tenantId, scope.tenant), eq(bookings.id, found.id)));
      await audit(scope.tx, scope.tenant, userId, action, found.id);
      return detail(scope, userId, id);
    });
  } catch (error) {
    if (overlaps(error)) return { outcome: "taken" as const };
    throw error;
  }
}
export async function moveBooking(db: Database, userId: string, tenantId: string, id: string, raw: unknown): Promise<TeamBookingDetail | { outcome: "taken" }> {
  await team(db, userId, tenantId, async () => undefined);
  const { startsAt } = moveInput.parse(raw), start = new Date(startsAt);
  if (start <= new Date()) throw new AccessError(400, message("Errors.somethingWentWrongPleaseTryAgain"));
  return changeBooking(db, userId, tenantId, id, "booking.move", (row) => ({ startsAt: start, endsAt: new Date(start.getTime() + row.minutes * 60_000), linkVersion: row.linkVersion + 1 }));
}
export async function cancelBooking(db: Database, userId: string, tenantId: string, id: string): Promise<TeamBookingDetail> {
  return await changeBooking(db, userId, tenantId, id, "booking.cancel", () => ({ status: "cancelled" as const })) as TeamBookingDetail;
}
export async function changeHost(db: Database, userId: string, tenantId: string, id: string, newHost: string): Promise<TeamBookingDetail | { outcome: "taken" }> {
  await team(db, userId, tenantId, async ({ tx, tenant, all }) => {
    if (!all) throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
    const [member] = await tx.select({ role: workspaceMembers.roleId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenant), eq(workspaceMembers.userId, newHost)));
    if (!member || isGuest(member.role)) throw missing();
  });
  return changeBooking(db, userId, tenantId, id, "booking.host", () => ({ hostUserId: newHost }));
}
