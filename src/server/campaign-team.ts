import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, campaigns, campaignDrafts, volunteerRoles, volunteers, users, workspaceMembers } from "../db/schema";
import { message } from "../i18n/messages";
import { departmentKeys, invitationInput } from "../lib/campaign-wizard";
import { uuidInput } from "../lib/contact-input";
import { inviteToTeam, invitationsOf, renewTeamInvitation, syntheticInvitationSink, type InvitationSender } from "./campaign-wizard-invitations";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

const missing = () => new AccessError(404, message("Campaigns.notFound"));
const placement = { department: z.enum(departmentKeys), userId: z.string().min(1).max(128) };
const change = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("add"), ...placement, leader: z.boolean().default(false), /** The name the project's first team in this area gets. */ teamName: z.string().trim().min(1).max(120).optional() }),
  z.strictObject({ action: z.literal("remove"), ...placement }),
  // One request: nobody is ever left on both teams, and the "leads" choice holds where they already are.
  z.strictObject({ action: z.literal("move"), ...placement, to: z.enum(departmentKeys), leader: z.boolean(), teamName: z.string().trim().min(1).max(120).optional() }),
  z.strictObject({ action: z.literal("setLeader"), ...placement, leader: z.boolean() }),
  z.strictObject({ action: z.literal("invite"), invitation: invitationInput }),
  z.strictObject({ action: z.enum(["resend", "cancel"]), invitationId: uuidInput }),
]);

async function checkCampaign(tx: Transaction, tenant: string, id: string) {
  const [row] = await tx.select({ id: campaigns.id }).from(campaigns)
    .where(and(eq(campaigns.tenantId, tenant), eq(campaigns.id, id), isNull(campaigns.archivedAt)));
  if (!row) throw missing();
}

async function draftOf(tx: Transaction, tenant: string, id: string) {
  const [draft] = await tx.select({ id: campaignDrafts.id }).from(campaignDrafts)
    .where(and(eq(campaignDrafts.tenantId, tenant), eq(campaignDrafts.campaignId, id)));
  return draft?.id;
}

export async function rosterOf(tx: Transaction, tenant: string, id: string) {
  return (await tx.execute<{ department: string; userId: string | null; name: string; leader: boolean }>(sql`
    select r.department, r.person as "userId", coalesce(u.name,'') as name, coalesce(r.leader,false) as leader
    from public.campaign_team(${tenant},${id}) r left join public.users u on u.id=r.person
    order by r.leader desc, u.name, r.person`)).rows;
}

export function listCampaignTeam(db: Database, actor: string, tenant: string, campaign: string) {
  const id = uuidInput.parse(campaign);
  return withTenant(db, actor, tenant, "campaigns:read", async (tx, scope, _, access) => {
    await checkCampaign(tx, scope, id);
    const manage = access === "owner" || access === "admin";
    const draft = manage && await draftOf(tx, scope, id);
    const rows = await rosterOf(tx, scope, id);
    const people = new Map<string, { userId: string; name: string }>();
    for (const { userId, name } of rows) if (userId) people.set(userId, { userId, name });
    const departments = departmentKeys.filter(key => rows.some(r => r.department === key)).map(key => ({
      key, placements: rows.flatMap(r => r.department === key && r.userId ? [{ userId: r.userId, leader: r.leader }] : []),
    }));
    // For who may change the team: the teams' ids (an email invitation names one) and the members who can be added.
    const teams = manage ? (await tx.select({ department: volunteerRoles.department, roleId: volunteerRoles.id }).from(volunteerRoles)
      .where(and(eq(volunteerRoles.tenantId, scope), eq(volunteerRoles.campaignId, id), eq(volunteerRoles.archived, false))))
      .flatMap((team) => team.department ? [{ department: team.department, roleId: team.roleId }] : []) : [];
    const candidates = manage ? await tx.select({ userId: workspaceMembers.userId, name: users.name, role: workspaceMembers.roleId }).from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.tenantId, scope), inArray(workspaceMembers.roleId, ["owner", "admin", "member"])))
      .orderBy(asc(users.name), asc(workspaceMembers.userId)).limit(500) : [];
    return { campaignId: id, manage, people: [...people.values()], departments, teams, candidates,
      invitations: draft ? await invitationsOf(tx, scope, draft) : [] };
  });
}

export async function changeCampaignTeam(db: Database, actor: string, tenant: string, campaign: string, raw: unknown,
  send: InvitationSender = syntheticInvitationSink) {
  const id = uuidInput.parse(campaign);
  const mail = await withTenant(db, actor, tenant, "campaigns:write", async (tx, scope, _, access) => {
    if (access !== "owner" && access !== "admin") throw new AccessError(403, message("Errors.workspaceAccessDenied"));
    const input = change.parse(raw);
    await checkCampaign(tx, scope, id);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('volunteer:' || ${scope}, 0))`);
    await tx.insert(auditLogs).values({ tenantId: scope, actorId: actor, action: "campaign.team." + input.action, targetId: id });
    if ("invitationId" in input || input.action === "invite") {
      const draft = await draftOf(tx, scope, id);
      if (!draft) throw missing();
      if (input.action === "invite") return inviteToTeam(tx, scope, actor, draft, id, input.invitation);
      return renewTeamInvitation(tx, scope, actor, draft, input.invitationId, input.action);
    }
    const teamOf = async (department: (typeof departmentKeys)[number], teamName?: string) => {
      let [role] = await tx.select().from(volunteerRoles).where(and(eq(volunteerRoles.tenantId, scope),
        eq(volunteerRoles.campaignId, id), eq(volunteerRoles.department, department))).for("update");
      // A project made without the wizard has no teams yet; the first person added makes theirs.
      if (!role && teamName) [role] = await tx.insert(volunteerRoles).values({ tenantId: scope, campaignId: id, department, name: teamName }).returning();
      if (!role) throw missing();
      return role;
    };
    // A member's record and an invited person's (no membership) name the same account.
    const on = (roleId: string) => and(eq(volunteers.tenantId, scope), eq(volunteers.roleId, roleId), or(eq(volunteers.userId, input.userId), eq(volunteers.accountId, input.userId)), isNull(volunteers.endDate));
    const place = async (roleId: string, leader: boolean) => {
      const [member] = await tx.select().from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, scope), eq(workspaceMembers.userId, input.userId)));
      if (!member || !["owner", "admin", "member"].includes(member.roleId)) throw new AccessError(400, message("Campaigns.assigneeInvalid"));
      await tx.insert(volunteers).values({ tenantId: scope, roleId, userId: input.userId, startDate: sql`current_date`, leader });
    };
    const end = async (roleId: string, set: { endDate: ReturnType<typeof sql>; leader: false } | { leader: boolean }) => {
      const [updated] = await tx.update(volunteers).set(set).where(on(roleId)).returning({ id: volunteers.id });
      if (!updated) throw missing();
    };
    const role = await teamOf(input.department, input.action === "add" ? input.teamName : undefined);
    if (input.action === "add") {
      if (!(await tx.select().from(volunteers).where(on(role.id))).length) await place(role.id, input.leader);
    } else if (input.action === "move") {
      if (input.to === input.department) return;
      const target = await teamOf(input.to, input.teamName);
      if ((await tx.select().from(volunteers).where(on(target.id))).length) await end(target.id, { leader: input.leader });
      else await place(target.id, input.leader);
      await end(role.id, { endDate: sql`current_date`, leader: false });
    } else await end(role.id, input.action === "remove" ? { endDate: sql`current_date`, leader: false } : { leader: input.leader });
  });
  if (mail) await Promise.resolve().then(() => send(mail)).catch(() => undefined);
  return { ok: true };
}
