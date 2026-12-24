import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  automationRuns, automationSteps, crmNotifications, homeLayouts, homePins, ministryLocations, ministryProfileFields, ministryProfiles, notificationAreaPreferences, notificationMutes,
  users, workspaceInvitations, workspaceMemberAccess, workspaceMembers, workspaceOwnershipOffers, workspaces,
} from "@/db/schema";
import { createContact } from "@/server/contacts";
import { inviteMember } from "@/server/access";
import { ownershipTransfer } from "@/server/ownership-transfer";
import { saveMinistryProfile } from "@/server/ministry-profile";
import { putMember, updateWorkspaceTimeZone } from "@/server/workspaces";
import { areaCases, managers, readers, writers, type MatrixFixture } from "./cases";
import { email } from "./fixture";

const ownName = "Synthetic matrix ministry profile";
const otherName = "Synthetic foreign ministry profile";
const ownInvite = "local-invite@example.invalid";
const otherInvite = "foreign-invite@example.invalid";
const editable = "matrix-access-target";
const manageMembers = { staff: managers, denied: 403 } as const;
const settings = { staff: managers, grants: ["settings", "manage"], denied: 403 } as const;
const membership = { staff: readers, allMembers: true, denied: 403 } as const;
const profile = (name: string) => ({ name: { value: name, visibility: "public" } });

export async function seedWorkspace({ db, people }: MatrixFixture) {
  await db.insert(users).values({ id: editable, name: editable, email: email(editable) });
  await putMember(db, people.owner, people.tenant, email(editable), "viewer");
  await updateWorkspaceTimeZone(db, people.owner, people.tenant, { timeZone: "America/Chicago" });
  await updateWorkspaceTimeZone(db, people.outsider, people.other, { timeZone: "Europe/Bucharest" });
  const saved = await saveMinistryProfile(db, people.owner, people.tenant, { version: 0, published: true, fields: profile(ownName) });
  await saveMinistryProfile(db, people.outsider, people.other, { version: 0, published: true, fields: profile(otherName) });
  await inviteMember(db, people.owner, people.tenant, { email: ownInvite, role: "member" });
  await inviteMember(db, people.outsider, people.other, { email: otherInvite, role: "member" });
  await putMember(db, people.outsider, people.other, email(people.admin), "admin");
  const ownOffer = await ownershipTransfer(db, people.owner, people.tenant, { action: "offer", recipientUserId: people.admin });
  const foreignOffer = await ownershipTransfer(db, people.outsider, people.other, { action: "offer", recipientUserId: people.admin });
  return { owner: people.owner, outsider: people.outsider, ownOffer: ownOffer.id!, foreignOffer: foreignOffer.id!, profileVersion: saved.version };
}

export const workspaceCases = areaCases<Awaited<ReturnType<typeof seedWorkspace>>>("", [
  {
    path: "/access", method: "GET", ...manageMembers,
    prepare: (_, records) => ({ excluded: [email(records.outsider)] }),
    verify: (text, records) => expect(text).toContain(email(records.owner)),
  },
  {
    path: "/access", method: "PUT", ...manageMembers, tables: [workspaceMembers, workspaceMemberAccess],
    prepare: (_, __, actor) => ({ body: { userId: editable, role: actor.label === "admin" ? "viewer" : "member" } }),
  },
  {
    path: "/appearance", method: "PATCH", ...settings, tables: [workspaces],
    prepare: () => ({ body: { brandTheme: "terracotta" } }),
    verify: (text) => expect(JSON.parse(text).brandTheme).toBe("terracotta"),
  },
  {
    path: "/automatic-steps", method: "GET", ...manageMembers,
    verify: (text) => expect(JSON.parse(text).steps).toHaveLength(2),
  },
  { path: "/automatic-steps", method: "POST", ...manageMembers, tables: [automationRuns] },
  {
    path: "/automatic-steps", method: "PUT", ...manageMembers, tables: [automationSteps],
    prepare: () => ({ body: { step: "followup_task", enabled: true } }),
  },
  { path: "/automatic-steps", method: "DELETE", ...manageMembers, tables: [automationSteps] },
  {
    path: "/audience", method: "PATCH", ...settings, tables: [workspaces],
    prepare: () => ({ body: { audience: "church" } }),
    verify: (text) => expect(JSON.parse(text).audience).toBe("church"),
  },
  {
    path: "/home", method: "GET", ...membership,
    prepare: () => ({ excluded: ["Europe/Bucharest"] }),
    verify: (text) => expect(JSON.parse(text).timeZone).toBe("America/Chicago"),
  },
  { path: "/home/activity", method: "GET", ...membership },
  { path: "/home/unread", method: "GET", ...membership },
  {
    path: "/time-zone", method: "PATCH", ...settings, tables: [workspaces],
    prepare: () => ({ body: { timeZone: "America/Denver" } }),
    verify: (text) => expect(JSON.parse(text).timeZone).toBe("America/Denver"),
  },
  {
    path: "/people-features", method: "PATCH", ...manageMembers, tables: [workspaces],
    prepare: () => ({ body: { organizations: true, pipelines: true } }),
    verify: (text) => expect(JSON.parse(text)).toEqual({ organizations: true, pipelines: true }),
  },
  {
    path: "/name", method: "PATCH", ...settings, tables: [workspaces],
    // The shared fixture keeps its name: the profile cases read it back.
    prepare: () => ({ body: { name: ownName } }),
    verify: (text) => expect(JSON.parse(text)).toEqual({ name: ownName }),
  },
  {
    path: "/invitations", method: "GET", ...manageMembers, prepare: () => ({ excluded: [otherInvite] }),
    verify: (text) => expect(text).toContain(ownInvite),
  },
  {
    path: "/invitations", method: "POST", ...manageMembers, status: 201, tables: [workspaceInvitations, workspaceMembers, workspaceMemberAccess],
    prepare: () => ({ body: { email: `${randomUUID()}@example.invalid`, role: "viewer" } }),
    verify: (text) => expect(JSON.parse(text).delivered).toBe(false),
  },
  {
    path: "/profile", method: "GET", grants: ["website", "manage"], staff: writers, denied: 404,
    prepare: () => ({ excluded: [otherName] }), verify: (text) => expect(text).toContain(ownName),
  },
  {
    path: "/profile", method: "PUT", grants: ["website", "manage"], staff: managers, denied: 404, tables: [ministryProfiles, ministryProfileFields, ministryLocations],
    prepare: (_, records, actor) => ({
      body: { version: records.profileVersion + (actor.label === "owner" ? 0 : actor.label === "admin" ? 1 : 2), details: { denomination: "Other", description: `Synthetic updated profile ${actor.label}` } },
      excluded: [otherName],
    }),
    verify: (text, records, actor) => expect(JSON.parse(text)).toEqual({ published: true, version: records.profileVersion + (actor.label === "owner" ? 1 : actor.label === "admin" ? 2 : 3) }),
  },
  { path: "/search", method: "GET", ...membership, prepare: () => ({ query: new URLSearchParams({ q: "matrix" }) }) },
  // Pin to Home: pinning reads the record (a person needs the right to read people); unpinning your own needs only membership.
  {
    path: "/home-pins", method: "PUT", staff: writers, grants: ["crm", "view", "manage"], denied: 403, tables: [homePins],
    prepare: async ({ db, people }) => ({ body: { kind: "person", id: (await createContact(db, people.owner, people.tenant, { name: "Synthetic pinned" })).id } }),
  },
  { path: "/home-pins", method: "DELETE", ...membership, tables: [homePins], prepare: () => ({ body: { kind: "person", id: randomUUID() } }) },
  { path: "/home-layout", method: "GET", ...membership },
  {
    path: "/home-layout", method: "PUT", ...membership, tables: [homeLayouts],
    prepare: () => ({ body: { order: ["recent", "focus", "notifications", "figures", "quick", "communities"], hidden: ["figures"], quick: ["task"] } }),
  },
  {
    path: "/home-layout/favorites", method: "PUT", ...membership, tables: [homeLayouts],
    prepare: () => ({ body: { favorites: ["tasks", "docs"] } }),
  },
  { path: "/home-layout", method: "DELETE", ...membership, tables: [homeLayouts] },
  // The one notifications list: any member reads and marks their own; each source checks its own right.
  { path: "/notifications", method: "GET", ...membership },
  { path: "/notifications", method: "POST", ...membership, tables: [crmNotifications], prepare: () => ({ body: { all: true } }) },
  { path: "/notifications/kinds", method: "GET", ...membership },
  { path: "/notifications/kinds", method: "PUT", ...membership, tables: [notificationMutes], prepare: () => ({ body: { kind: "task_assigned", on: false } }) },
  { path: "/notifications/preferences", method: "GET", ...membership },
  {
    path: "/notifications/preferences", method: "PUT", ...membership, tables: [notificationAreaPreferences],
    prepare: () => ({ body: { communities: false } }),
  },
  {
    path: "/ownership-transfer", method: "GET", ...membership,
    prepare: (_, records) => ({ excluded: [records.foreignOffer] }),
    verify: (text, records, actor) => {
      const offer = JSON.parse(text).offer;
      if (actor.label === "owner" || actor.label === "admin") expect(offer.id).toBe(records.ownOffer);
      else expect(offer).toBeNull();
    },
  },
  {
    path: "/ownership-transfer", method: "POST", ...membership, staff: ["owner"], allMembers: false, scenario: "cancel",
    denied: 404, deniedFor: (actor) => ["non-member", "other ministry"].includes(actor.label) ? 403 : undefined,
    tables: [workspaceOwnershipOffers, workspaceMembers, crmNotifications], denialAuditAction: "ministry.ownership_transfer",
    prepare: (_, records) => ({ body: { action: "cancel", offerId: records.ownOffer }, excluded: [records.foreignOffer] }),
    verify: (text) => expect(JSON.parse(text).outcome).toBe("cancelled"),
  },
  { path: "/ownership-transfer/notifications", method: "GET", ...membership },
  {
    path: "/ownership-transfer/notifications", method: "POST", ...membership, tables: [crmNotifications],
    prepare: () => ({ body: { ids: "all" } }),
  },
]);
