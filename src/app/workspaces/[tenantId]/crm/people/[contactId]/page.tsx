import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { History, AtSign, Building2, CalendarDays, Mail, Phone, ShieldCheck, SlidersHorizontal, StickyNote, UserRound } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { noteRecentOpen } from "@/server/recent-open";
import { getWorkspace } from "@/server/workspaces";
import { isHomePinned } from "@/server/home-pins";
import { RecordPinMenu } from "@/components/crm/record-pin-menu";
import { getContact } from "@/server/contacts";
import { getTimeline } from "@/server/activity";
import { getRecordCustomFields } from "@/server/crm-fields";
import { associationPermissions } from "@/server/crm-associations";
import { ContactPermissions } from "@/components/crm/associations/contact-permissions";
import { LogActivityDialog } from "@/components/crm/associations/log-activity-dialog";
import { listRelatedDeals } from "@/server/crm-deals";
import { fundraisingEnabled } from "@/server/fundraising";
import { donorGivingHistory } from "@/server/giving-history";
import { givingNames } from "@/server/giving-page-data";
import { DonorGivingCard } from "@/components/giving/donor-giving-card";
import { PersonStar } from "@/components/crm/person-star";
import { PersonKinds } from "@/components/crm/kinds";
import { starredAmong } from "@/server/crm-stars";
import { withTenant } from "@/server/tenancy";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import type { ConsentLabel } from "@/lib/consent-labels";
import { AccessState } from "@/components/access-state";
import { ConsentForm } from "@/components/consent-form";
import { DoNotContact } from "@/components/crm/do-not-contact";
import { getContactRestriction } from "@/server/crm-restrictions";
import { StatusBadge } from "@/components/status-badge";
import { consentTone } from "@/lib/crm-consent-tone";
import { consentControls } from "@/lib/consent-controls";
import { EraseContact } from "@/components/erase-contact";
import { ActivityTimeline, NoteComposer } from "@/components/crm/activity-timeline";
import { LinkedRecords } from "@/components/campaigns/linked-records";
import { RelatedTasks } from "@/components/crm/tasks/related-tasks";
import { ContactActions, PhoneContactActions } from "@/components/crm/contact-actions";
import { CompanyLinks } from "@/components/crm/company-links";
import { ContactFields, ContactNotes } from "@/components/crm/contact-fields";
import { StaleNotice } from "@/components/crm/stale-notice";
import { initials } from "@/components/crm/format";
import { MergeDialog } from "@/components/crm/merge-dialog";
import { NextStep, OpenStep } from "@/components/next-step/next-step";
import type { NextStepAction } from "@/lib/next-step";
import { servingPageLink } from "@/lib/site-address";
import { returnPath } from "@/lib/next-step";
import { PersonPhoneActions } from "@/components/crm/person-phone-actions";
import { PossibleDuplicates } from "@/components/crm/possible-duplicates";
import { CustomFields } from "@/components/crm/custom-fields";
import { DealForm } from "@/components/crm/deals/deal-form";
import { RelatedDeals } from "@/components/crm/deals/related-deals";
import { RecordProvider } from "@/components/crm/record-context";
import { RecordTitle } from "@/components/crm/record-title";
import { RecordBackLink, RecordGrid, RecordHeader } from "@/components/crm/record-layout";
import { RecordHistoryTabs, RecordPhoneTabBar, RecordPhoneTabs } from "@/components/crm/record-phone";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemContent, ItemGroup, ItemHeader, ItemTitle } from "@/components/ui/item";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Crm");
  return { title: t("pageTitle", { page: t("person") }) };
}

export default async function PersonPage({ params, searchParams }: { params: Promise<{ tenantId: string; contactId: string }>; searchParams?: Promise<{ from?: string; /** A project just created for this person. */ add?: string; /** From a deletion request. */ erase?: string }> }) {
  const t = await getTranslations("Crm");
  const old = await getTranslations("AppWorkspacesContactsPage");
  const labels = await getTranslations("ConsentLabels");
  const format = await getFormatter();
  const session = await pageSession(), { tenantId, contactId } = await params;
  const list = `/workspaces/${tenantId}/crm/people`, from = returnPath(tenantId, (await searchParams)?.from), back = from ?? list;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(contactId).success) return <AccessState missing href={back} />;
  const result = await Promise.all([getWorkspace(getDb(), session.user.id, tenantId), getContact(getDb(), session.user.id, tenantId, contactId), getTimeline(getDb(), session.user.id, tenantId, "person", contactId), getRecordCustomFields(getDb(), session.user.id, tenantId, "person", contactId), associationPermissions(getDb(), session.user.id, tenantId, contactId)])
    .catch((error: unknown) => { if (error instanceof AccessError) return { status: error.status }; throw error; });
  if (!Array.isArray(result)) return <AccessState missing={result.status === 404} href={result.status === 404 ? back : "/"} />;
  const [workspace, contact, activity, custom, permissions] = result, writable = can(workspace.role, "contacts:write"), controls = consentControls(workspace.role);
  const related = can(workspace.role, "opportunities:read") ? await listRelatedDeals(getDb(), session.user.id, tenantId, "person", contactId) : null;
  // Giving tab (manual giving, 10 Dec 2026): owners and admins (giving:read_donors), wherever fundraising is on; nobody else sees the tab.
  const giving = fundraisingEnabled() && can(workspace.role, "giving:read_donors") && can(workspace.role, "contacts:read")
    ? await Promise.all([donorGivingHistory(getDb(), session.user.id, tenantId, contactId), givingNames(getDb(), session.user.id, tenantId, workspace.role)]) : null;
  const givingT = await getTranslations("ManualGiving");
  const value = (kind: "email" | "phone" | "social") => contact.identifiers.find((item) => item.kind === kind)?.value ?? "";
  const primary = contact.companies.find((item) => item.isPrimary);
  const starred = await withTenant(getDb(), session.user.id, tenantId, "contacts:read", async (tx, tenant) => (await starredAmong(tx, tenant, session.user.id, [contact.id])).has(contact.id));
  const pinned = await isHomePinned(getDb(), session.user.id, tenantId, "person", contactId);
  noteRecentOpen(session.user.id, tenantId, "contact", contactId);
  // Phone (Harvest Mobile M4, prototype contactDetail): a centred profile, the Email, Call and Note buttons, then Overview, Activity and Consent
  // history as pill tabs over the same regions. Desktop keeps the side-by-side regions.
  // Owners and admins only, as the server enforces: everyone else gets no switch at all.
  const restriction = can(workspace.role, "connect:privacy") ? await getContactRestriction(getDb(), session.user.id, tenantId, contactId) : null;
  const tabs = [{ id: "overview", label: t("overviewTab") }, { id: "activity", label: t("activityTab") }, { id: "consent", label: old("consentHistory") }, ...(giving ? [{ id: "giving", label: givingT("donor.tab") }] : [])];
  const added = uuidInput.safeParse((await searchParams)?.add), addTo = added.success ? added.data : null;
  const person = { id: contact.id, label: contact.name };
  const steps: NextStepAction[] = [
            ...can(workspace.role, "tasks:write") ? [{ label: "followUp" as const, kind: "followUp" as const, person }] : [],
            ...fundraisingEnabled() && can(workspace.role, "giving:record") ? [{ label: "recordGift" as const, kind: "gift" as const, person }] : [],
  ];
  // Serving: the person joins a team (or a project's team) only when they accept the invitation.
  const invite = { kind: "serve" as const, contactId: contact.id, person: contact.name, email: value("email") ?? "", link: servingPageLink() };
  const teamSteps: NextStepAction[] = can(workspace.role, "volunteers:manage") ? [
    { ...invite, label: "inviteToServe", pickProject: false },
    ...can(workspace.role, "campaigns:write") ? [{ ...invite, label: "addToProject" as const, pickProject: true }] : [],
  ] : [];
  return <RecordProvider endpoint={`/api/workspaces/${tenantId}/contacts/${contactId}`} version={contact.version} writable={writable}>
    <RecordPhoneTabs heading={t("person")}>
      <RecordHeader back={<RecordBackLink href={back} label={from ? (await getTranslations("NextStep"))("back") : t("allPeople")} />}>
        <div className="flex min-w-0 flex-1 items-center gap-3.5 phone-page:flex-col phone-page:gap-2 phone-page:pt-1 phone-page:text-center">
          <Avatar className="size-12 border phone-page:size-[58px]" aria-hidden="true"><AvatarFallback className="bg-selected text-lg font-medium phone-page:text-[19px]">{initials(contact.name)}</AvatarFallback></Avatar>
          <div className="min-w-0 flex-1 phone-page:w-full">
            <RecordTitle field="name" value={contact.name} label={t("fields.name")} maxLength={100} phoneProfile />
            <p data-phone-keep className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground phone-page:justify-center">
              {primary && <Link href={`/workspaces/${tenantId}/crm/companies/${primary.companyId}`} className="flex items-center gap-1.5 hover:underline"><Building2 className="size-3.5 shrink-0" aria-hidden="true" />{primary.title ? t("roleAt", { role: primary.title, company: primary.name }) : primary.name}</Link>}
              <span className="flex items-center gap-1.5"><CalendarDays className="size-3.5" aria-hidden="true" />{t("addedOn", { date: format.dateTime(contact.createdAt, "date") })}</span>
            </p>
            <ContactActions email={value("email")} phone={value("phone")} />
          </div>
        </div>
        {/* Below lg both live elsewhere (the list star, the header •••), so the wrapper takes no space there. */}
        <div className="flex items-center gap-1 max-lg:hidden">
          <NextStep tenantId={tenantId} actions={[...steps, ...teamSteps]} className="max-lg:hidden" />
          {/* The viewer's own star, as on the People list (wide screens; the phone stars from the list). */}
          <PersonStar tenantId={tenantId} contactId={contact.id} name={contact.name} starred={starred} className="max-lg:hidden" />
          {can(workspace.role, "contacts:merge") ? <MergeDialog tenantId={tenantId} contactId={contact.id} contactName={contact.name} headerMenu pinned={pinned} next={teamSteps} /> : null}
        </div>
      </RecordHeader>
      {!can(workspace.role, "contacts:merge") && <RecordPinMenu tenantId={tenantId} kind="person" id={contact.id} pinned={pinned} next={teamSteps} />}
      <PhoneContactActions email={value("email")} phone={value("phone")} note={can(workspace.role, "notes:write")} />
      <PersonPhoneActions tenantId={tenantId} person={{ id: contact.id, label: contact.name }} followUp={can(workspace.role, "tasks:write")} gift={fundraisingEnabled() && can(workspace.role, "giving:record")} />
      <RecordPhoneTabBar label={t("recordSections")} tabs={tabs} />
      {addTo && teamSteps.length > 1 && <OpenStep tenantId={tenantId} after={`/workspaces/${tenantId}/crm/people/${contactId}`} action={{ ...invite, label: "addToProject", pickProject: true, initialProject: addTo }} />}
      {!writable && <Alert><AlertDescription>{t("viewOnlyRecord")}</AlertDescription></Alert>}
      <StaleNotice />
      <PossibleDuplicates items={contact.possibleDuplicates.map((item) => ({ id: item.id, name: item.name, href: `${list}/${item.id}`, hint: t("addedOn", { date: format.dateTime(item.createdAt, "date") }) }))} kind="person"
        action={can(workspace.role, "contacts:merge") ? (item) => <MergeDialog tenantId={tenantId} contactId={contact.id} contactName={contact.name} preset={item} compact /> : undefined} />
      {/* Profile, context and history side by side on wide screens; history spans
          the row below on medium screens; one column on phones. */}
      <RecordGrid
        profile={<>
          <Card className="gap-3"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><UserRound className="size-4 text-muted-foreground" aria-hidden="true" />{t("details")}</CardTitle></CardHeader>
            <CardContent className="space-y-4"><PersonKinds value={contact.kinds} /><ContactFields email={value("email")} phone={value("phone")} social={value("social")} icons={{ email: <Mail aria-hidden="true" />, phone: <Phone aria-hidden="true" />, social: <AtSign aria-hidden="true" /> }} /></CardContent></Card>
          {contact.sourceHistory && <Card className="gap-3"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><History className="size-4 text-muted-foreground" aria-hidden="true" />{t("sourceHistory.title")}</CardTitle></CardHeader><CardContent>
            {contact.sourceHistory.length ? <ul className="space-y-3">{contact.sourceHistory.map(event => <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{t("sourceHistory.event", {source: t(`sourceHistory.${event.kind}`), outcome: t(`sourceHistory.${event.outcome}`)})}{event.revertedAt ? t("sourceHistory.revertedSuffix") : ""}{event.sourceLabel&&<span className="block text-xs text-muted-foreground">{event.sourceLabel}{event.entryRoute?t("sourceHistory.route",{route:t(`sourceHistory.${event.entryRoute}`)}):""}</span>}</span><time dateTime={event.occurredAt.toISOString()} className="text-xs text-muted-foreground">{format.dateTime(event.occurredAt, "date")}</time></li>)}</ul> : <p className="text-sm text-muted-foreground">{t("sourceHistory.unknown")}</p>}
            {contact.sourceHistoryHasMore && <p className="mt-3 text-xs text-muted-foreground">{t("sourceHistory.recentLimit")}</p>}
          </CardContent></Card>}
          {(custom.definitions.length > 0 || can(workspace.role, "crm:fields_write")) && <Card className="gap-3"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden="true" />{t("customFields")}</CardTitle></CardHeader>
            <CardContent><CustomFields fields={custom.definitions} values={custom.values} related={custom.related} tenantId={tenantId} manageHref={can(workspace.role, "crm:fields_write") ? `/workspaces/${tenantId}/crm/settings/fields?object=person` : null} /></CardContent></Card>}
          {/* With a People feature off its card shows only when this person already has something in it. */}
          {(workspace.peopleOrganizations || contact.companies.length > 0) && <Card className="gap-3"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><Building2 className="size-4 text-muted-foreground" aria-hidden="true" />{t("companies")}</CardTitle></CardHeader>
            <CardContent><CompanyLinks tenantId={tenantId} contactId={contactId} links={contact.companies} writable={writable && workspace.peopleOrganizations} /></CardContent></Card>}
          <RelatedTasks tenantId={tenantId} userId={session.user.id} role={workspace.role} type="person" record={{ id: contact.id, name: contact.name }} />
          {can(workspace.role, "campaigns:read") && <LinkedRecords tenantId={tenantId} record={{ kind: "person", id: contact.id }} />}
          {related && (workspace.peoplePipelines || related.deals.length > 0) && <RelatedDeals tenantId={tenantId} deals={related.deals} today={related.today}
            action={workspace.peoplePipelines && can(workspace.role, "opportunities:write") ? <DealForm tenantId={tenantId} members={related.members} person={{ id: contact.id, label: contact.name }} variant="outline" /> : undefined} />}
        </>}
        context={<>
          <Card className="gap-3"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><StickyNote className="size-4 text-muted-foreground" aria-hidden="true" />{t("fields.notes")}</CardTitle></CardHeader>
            <CardContent><ContactNotes value={contact.notes} /></CardContent></Card>
          <Card className="gap-3"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />{old("marketingPreferences")}</CardTitle></CardHeader>
            <CardContent className="space-y-3"><ItemGroup className="gap-3">{(["email", "sms", "social"] as const).map((channel) => { const latest = contact.effectiveConsents.find((row) => row.channel === channel && row.purpose === "marketing"); return <Item role="listitem" key={channel} size="sm" className="justify-between p-0"><ItemTitle className="text-xs">{labels(channel as ConsentLabel)}</ItemTitle><StatusBadge tone={consentTone(latest?.status ?? "none")} label={latest ? labels(latest.status as ConsentLabel) : old("notRecorded")} /></Item>; })}</ItemGroup>
              <p className="pt-2 text-xs leading-relaxed text-muted-foreground">{old("aContactRecordDoesNotImplyPermissionTo")}</p></CardContent></Card>
          {restriction && <DoNotContact tenantId={tenantId} contactId={contactId} restricted={restriction.restricted} />}
          <ContactPermissions personName={contact.name} refused={contact.effectiveConsents.filter((event) => event.status === "withdrawn").map((event) => ({ purpose: event.purpose, channel: event.channel, at: new Date(event.occurredAt).toISOString() }))} tenantId={tenantId} contactId={contactId} permissions={permissions.purposes} canGrant={controls.canGrant} canWithdraw={controls.canWithdraw} />
        </>}
        history={<>
          <RecordHistoryTabs tabs={[{ ...tabs[1]!, content: <Card><CardContent className="space-y-5">
              {writable && <div className="flex justify-end"><LogActivityDialog tenantId={tenantId} contactId={contactId} /></div>}
              {can(workspace.role, "notes:write") && <NoteComposer tenantId={tenantId} target="person" targetId={contactId} />}
              <ActivityTimeline items={activity.items} nextCursor={activity.nextCursor} endpoint={`/api/workspaces/${tenantId}/contacts/${contactId}/timeline`} tenantId={tenantId} subject="person" currentUserId={session.user.id}
                customLabels={Object.fromEntries(custom.definitions.map((field) => [field.key, field.label]))} canWriteNotes={can(workspace.role, "notes:write")} canModerate={workspace.role === "owner" || workspace.role === "admin"} /></CardContent></Card> },
            { ...tabs[2]!, content: <Card><CardHeader className="flex flex-row items-center justify-between gap-3"><CardTitle className="text-sm">{old("consentHistory")}</CardTitle>{controls.canRecord && <ConsentForm tenantId={tenantId} contactId={contactId} statuses={controls.statuses} />}</CardHeader>
              <CardContent>{contact.consents.length ? <ItemGroup className="gap-5">{contact.consents.map((consent) => <Item role="listitem" key={consent.id} className="min-w-0 items-start rounded-none border-l-2 border-l-border p-0 pl-4"><ItemContent className="min-w-0"><ItemHeader><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-medium capitalize">{consent.channel ? labels(consent.channel as ConsentLabel) : old("channelUnavailable")}</span><StatusBadge tone={consentTone(consent.status)} label={labels(consent.status as ConsentLabel)} />{consent.status === "granted" && contact.effectiveConsents.some((event) => event.channel === consent.channel && event.purpose === consent.purpose && event.status === "withdrawn") && <StatusBadge tone="neutral" label={old("didNotOverrideWithdrawal")} />}<time className="ml-auto text-xs text-muted-foreground" dateTime={consent.occurredAt.toISOString()}>{format.dateTime(consent.occurredAt, "dateTime")}</time></div></ItemHeader><ItemTitle className="text-xs">{old("consentNotice", { purpose: labels(consent.purpose as ConsentLabel), version: labels(consent.noticeVersion as ConsentLabel) })}</ItemTitle><p className="mt-1 text-xs text-muted-foreground">{old("recordedBy", { date: format.dateTime(consent.recordedAt, "dateTime"), actor: consent.recordedBy ? consent.recordedBy === session.user.id ? old("you") : old("aWorkspaceMember") : consent.noticeVersion==="connect-immutable"?old("responseChoice"):consent.noticeVersion==="subject-withdrawal"?old("privacyRequest"):old("legacyActorUnavailable") })}</p><p className="mt-2 break-words text-xs font-medium">{consent.source}</p><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">{consent.evidence}</p></ItemContent></Item>)}</ItemGroup>
                : <Empty className="p-3 py-5 md:p-3"><EmptyHeader><EmptyMedia variant="icon"><ShieldCheck aria-hidden="true" /></EmptyMedia><EmptyTitle className="text-sm">{old("noConsentRecorded")}</EmptyTitle><EmptyDescription>{old("whenSomeoneSharesAChannelPreferenceRecordTheir")}</EmptyDescription></EmptyHeader></Empty>}</CardContent></Card> },
            ...(giving ? [{ ...tabs[3]!, content: <DonorGivingCard tenantId={tenantId} contact={{ id: contact.id, name: contact.name }} history={giving[0]}
              names={{ campaigns: giving[1].campaigns, fundraising: giving[1].fundraising }} /> }] : [])]} />
        </>} />
      {can(workspace.role, "contacts:erase") && <div data-record-overview className="flex justify-end"><EraseContact tenantId={tenantId} contactId={contactId} asked={(await searchParams)?.erase === "1"} /></div>}
    </RecordPhoneTabs>
  </RecordProvider>;
}
