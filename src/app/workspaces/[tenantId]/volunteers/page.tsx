import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { returnPath } from "@/lib/next-step";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { servingPageLink } from "@/lib/site-address";
import { getVolunteerRoster } from "@/server/volunteer-roster";
import { listWizardMembers } from "@/server/campaign-wizard-members";
import { getContact } from "@/server/contacts";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { isDay, monthOf, visibleTabs, weekOf, zonedToday, type RosterNames, type RosterRange, type RosterTab, plainRoster } from "@/lib/volunteer-roster-ui";
import { AccessState } from "@/components/access-state";
import { VolunteersScreen } from "@/components/volunteers/volunteers-screen";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Volunteers"))("title") }; }

type Props = { params: Promise<{ tenantId: string }>; searchParams: Promise<{ tab?: string; day?: string; from?: string }> };
// Contact names for the role directory: one read per CRM person, so only the first ones are named; the rest show initials and "Volunteer".
const contactNameLimit = 50;

/**
 * Operations > Ministry > Volunteers: the rota (a week), teams, requests (staff) and availability (a month). Owners, admins, members and collaborators
 * with a Volunteers grant open it (the roster API's read rule); staff controls follow volunteers:manage. Names come only from what the viewer may read:
 * members through the campaign member list (campaigns:write), CRM people through People (contacts:read); anyone else shows initials and "Volunteer".
 */
export default async function VolunteersPage({ params, searchParams }: Props) {
  const session = await pageSession(), { tenantId } = await params, query = await searchParams;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "volunteers:manage")) return <AccessState />;
  const manage = can(workspace.role, "volunteers:manage"), tabs = visibleTabs(manage);
  const tab: RosterTab = tabs.includes(query.tab as RosterTab) ? query.tab as RosterTab : "rota";
  const today = zonedToday(workspace.timeZone), day = isDay(query.day) ? query.day : today;
  // Availability shows a month; Requests looks back a month and ahead three; Rota and Teams show the week.
  const range: RosterRange = tab === "availability" ? monthOf(day) : tab === "requests" ? { from: weekOf(addMonths(today, -1)).from, to: addMonths(today, 3) } : weekOf(day);
  const found = await getVolunteerRoster(db, user, tenantId, range).catch(denied);
  if (!found) return <AccessState />;
  const roster = plainRoster(found);

  const names: RosterNames = { users: {}, contacts: {} };
  if (can(workspace.role, "campaigns:write")) for (const member of await listWizardMembers(db, user, tenantId).catch(() => [])) if (member.name) names.users[member.id] = member.name;
  // People who accepted an invitation are not members: their names come with the roster.
  for (const volunteer of roster.volunteers ?? []) if (volunteer.invited && volunteer.userId && volunteer.displayName) names.users[volunteer.userId] = volunteer.displayName;
  if (session.user.name?.trim()) names.users[user] = session.user.name.trim();
  if (manage && can(workspace.role, "contacts:read")) {
    const ids = [...new Set((roster.volunteers ?? []).map((volunteer) => volunteer.contactId).filter((id): id is string => Boolean(id)))].slice(0, contactNameLimit);
    for (const contact of await Promise.all(ids.map((id) => getContact(db, user, tenantId, id).catch(() => null)))) if (contact?.name) names.contacts[contact.id] = contact.name;
  }
  // "Next step" brought the person here (an event): a way back to it.
  const from = returnPath(tenantId, query.from), back = from ? (await getTranslations("NextStep"))("back") : "";
  const screen = <VolunteersScreen tenantId={tenantId} tab={tab} tabs={tabs} day={day} today={today} range={range} roster={roster} names={names} me={user}
    manage={manage} people={can(workspace.role, "contacts:read")} projects={can(workspace.role, "campaigns:read")} timeZone={workspace.timeZone} servingUrl={servingPageLink()} />;
  if (!from) return screen;
  return <div className="space-y-3"><Button asChild variant="outline" className="min-h-11"><Link href={from} prefetch={false} data-next-step-back=""><ArrowLeft aria-hidden="true" />{back}</Link></Button>{screen}</div>;
}

function addMonths(day: string, months: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}
