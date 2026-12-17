"use client";
// Review-only local design gallery; no real records, consent, invitations, sends, collection or payments.
import { useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, Check, ChevronRight, FolderKanban, UsersRound, Wallet, CalendarDays, BookOpen, FileText, MessageCircle, Waypoints, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Stage = { title: string; rows: [string, string][] };
type Journey = { title: string; subtitle: string; stages: Stage[] };
const journeys: Record<string,Journey> = {
 Evangelist:{title:"Tanzania Gospel Crusade",subtitle:"Illustrative outreach project · April 17–May 10, 2027",stages:[
  {title:"Planning",rows:[["Project","Tanzania Gospel Crusade"],["Departments","Logistics, evangelism, worship, follow-up"],["Milestones","Venue confirmed, team trained, outreach launched"]]},
  {title:"Team",rows:[["Evangelism","Assigned department leader"],["Counseling","Volunteer recruitment"],["Worship","Minister directory inquiry"],["Follow-up","Separately authorized case workers"]]},
  {title:"Funding",rows:[["Budget","$25,000 planned"],["Recorded funding","$18,500 illustrative"],["Expenses","Shared ministry ledger"]]},
  {title:"Promotion",rows:[["Landing page","Public crusade page"],["Social","Linked content drafts"],["Newsletter","Opted-in subscribers"],["Registration","Public event form"]]},
  {title:"Outreach",rows:[["Events","Crusades and outreach"],["Response form","Consented adult intake only if activated"],["QR codes","Event-specific links"],["Offline","Separately gated secure capture"]]},
  {title:"Follow-up",rows:[["New responses","Restricted case queue"],["Assignment","Authorized counselor"],["Local churches","Consented referral if approved"],["Next step","Contact attempt and agreed action"]]},
  {title:"Discipleship",rows:[["Community","Foundations of Faith"],["Course","12 illustrative lessons"],["Reading plan","Optional Gospel of John plan"],["Meetings","Weekly gatherings"]]},
  {title:"Reporting",rows:[["Impact","Actual recorded response totals"],["Follow-up","Accepted referral and contact outcomes"],["Finance","Planned and actual ledger totals"],["Report","Reviewed aggregate update"]]}]},
 Church:{title:"Sunday service",subtitle:"Recurring gathering · weekly rhythm",stages:[
  {title:"Preparation",rows:[["Teaching","Sermon and notes"],["Team","Worship and hospitality assignments"],["Announcement","Approved content draft"]]},
  {title:"During service",rows:[["Visitors","Voluntary connection forms"],["Attendance","Actual permitted records"]]},
  {title:"After service",rows:[["Follow-up","Authorized visitor contact"],["Resources","Publish approved sermon"],["Team","Review future shifts"]]},
  {title:"Ongoing",rows:[["Small groups","Optional community invitation"],["Giving","Shared ledger"],["Minister","Scoped service inquiry"]]}]},
 Missionary:{title:"Tanzania 2027",subtitle:"Illustrative mission workspace",stages:[
  {title:"Prepare",rows:[["Travel","Private flights, accommodations, documents"],["Tasks","12 of 18 illustrative tasks complete"]]},
  {title:"Partnerships",rows:[["Funding","$4,200 recorded / $6,000 goal (fictional)"],["Partners","One contact with multiple roles"],["Next action","Personal thank-you"]]},
  {title:"Serve",rows:[["Events","Local outreach activities"],["Budget","Shared ledger and actual expenses"],["Journal","Workspace-owned private source notes"]]},
  {title:"Report",rows:[["Update","Article, newsletter, social and report drafts"],["Review","Consent, redaction and approval"],["Publish","Explicit approved action"]]}]},
 Creator:{title:"Identity in Christ",subtitle:"One teaching, multiple authorized formats",stages:[
  {title:"Create",rows:[["Source","Original teaching"],["Derivatives","Lesson, article, social, workbook, newsletter, discussion"]]},
  {title:"Publish",rows:[["Course","One canonical free course"],["Public page","Eligible catalog link"],["Community","Classroom association"]]},
  {title:"Deliver",rows:[["Enrollment","Explicit accepted student access"],["Library","Same course and progress"],["Gatherings","Linked learning events"]]},
  {title:"Review",rows:[["Progress","Authorized aggregate completion"],["Next step","Optional next course"],["Commerce","Deferred paid activation"]]}]},
 Nonprofit:{title:"Community outreach project",subtitle:"Illustrative funded initiative",stages:[
  {title:"Plan",rows:[["Funding","$8,500 illustrative"],["Goals","12 activities"],["Team","24 illustrative volunteers"]]},
  {title:"Execute",rows:[["Activities","8 / 12 illustrative complete"],["Roster","Accepted assignments"],["Expenses","$5,240 illustrative actuals"]]},
  {title:"Reconcile",rows:[["Budget","Compare planned and actual by currency"],["Corrections","One canonical expense"],["Report","Reviewed aggregate outcomes"]]}]},
 Believer:{title:"Personal Harvest",subtitle:"Optional opportunities, not a spiritual score",stages:[
  {title:"Discover",rows:[["Church","Map or list, manual area fallback"],["Public profile","View without forced signup"]]},
  {title:"Connect",rows:[["Community","Explicit join"],["Events","Voluntary attendance"]]},
  {title:"Grow",rows:[["Course","Personal Library access"],["Bible","Private notes and reading"]]},
  {title:"Serve",rows:[["Volunteer","Accept scoped invitation"],["Ministry","Optional create or join workspace"]]}]},
 Minister:{title:"Serve through Harvest",subtitle:"Person-owned opt-in public identity",stages:[
  {title:"Profile",rows:[["Roles","Skills and broad service region"],["Visibility","Public or eligible churches only"]]},
  {title:"Inquiry",rows:[["Church","Scoped invitation"],["Response","Accept conversation or decline"]]},
  {title:"Agreement",rows:[["Details","Mutually confirm dates and expectations"],["Assignment","Separate authorized explicit link"]]}]}
};
const recipes:Record<string,string[]> = {
 "Form accepted":["Check purpose and consent","Create approved restricted case","Assign permitted follow-up task","Review after 3 days"],
 "Gift confirmed":["Link authorized donor record","Create thank-you task","Refresh finance projection"],
 "Course completed":["Check eligibility and preferences","Suggest next course","Offer gathering"],
 "Event registered":["Issue eligible event access","Schedule permitted reminder","Refresh roster"],
 "Project completed":["Review unresolved work and finance","Prepare report draft","Request human review"],
 "Minister accepts conversation":["Discuss details","Confirm mutual agreement","Link separately approved assignment"]
};
const actions:Record<string,string[]> = {
 Contact:["Start permitted conversation","Create follow-up task","Link to project","Invite to community","Schedule meeting"],
 Event:["Assign volunteers","Create registration form","Draft promotional content","Link to project","Prepare report"],
 Article:["Draft social post","Draft newsletter","Use in course lesson","Draft community discussion"],
 Donation:["Create thank-you task","Open authorized donor relationship","Review fund allocation","Receipt if eligible"],
 Minister:["Invite to serve","Request conversation","Save to shortlist","Link confirmed assignment"]
};
const templates:Record<string,string[]> = {
 "Evangelistic crusade":["Department structure","Preparation milestones","Fundraising goal","Response form draft","Follow-up workflow"],
 "Mission trip":["Travel checklist","Mission budget","Partner communication","Ministry events","Reporting checklist"],
 "Church planting":["Leadership team","Gathering schedule","Community setup","Funding plan","Discipleship curriculum"],
 Conference:["Speaker coordination","Registration","Volunteer schedule","Promotion plan","Attendee follow-up"],
 "Course launch":["Curriculum preparation","Public landing page","Content promotion","Community discussion","Student onboarding"],
 Fundraiser:["Funding goal","Public giving page","Partner communication","Expense tracking","Progress report"],
 "Recurring church service":["Event series","Volunteer shifts","Prep tasks","Visitor follow-up"]
};
const galleries=["Journeys","Follow-up","Shared records","Actions","Templates","Automations","Handoffs","Architecture"] as const;
type Gallery=typeof galleries[number];
const sharedTask={id:"synthetic-task-01",title:"Confirm venue",assignee:"Project coordinator"};
const sharedExpense={id:"synthetic-expense-01",amount:250,currency:"USD"};
const sharedRecords=[["Task","Home, project, contact, calendar"],["Event","Project, community, calendar, public page"],["Course","Library, Classroom, storefront, Discover"],["Expense","Finance, project budget, reports"],["Contact","CRM, donor relationships, volunteers"],["Article","Website, publish calendar, project"],["Form","Connect, project, public page"],["File","Files, project, course resources"],["Conversation","Inbox and authorized relationship context"]];
export default function WorkflowReference(){
 const [device,setDevice]=useState<"Phone"|"Desktop">("Phone");
 const [gallery,setGallery]=useState<Gallery>("Journeys");
 const [persona,setPersona]=useState("Evangelist");
 const [stage,setStage]=useState(0);
 const [trigger,setTrigger]=useState("Form accepted");
 const [source,setSource]=useState("Contact");
 const [template,setTemplate]=useState("Evangelistic crusade");
 const [excluded,setExcluded]=useState<Record<string,boolean>>({});
 const [view,setView]=useState("Project");
 const [taskDone,setTaskDone]=useState(false);
 const [caseState,setCaseState]=useState("Unassigned");
 const [notice,setNotice]=useState("");
 const [partner,setPartner]=useState("Maria");
 const [approved,setApproved]=useState(false);
 const journey=journeys[persona];
 const title=(s:string)=><h2 className="text-xl font-semibold tracking-tight">{s}</h2>;
 const row=(n:string,d:string)=><div key={n} className="flex items-center justify-between gap-3 border-b py-3"><div><p className="text-sm font-medium">{n}</p><p className="text-xs text-muted-foreground">{d}</p></div><ChevronRight className="size-4 shrink-0 text-muted-foreground"/></div>;
 const select=(value:string,options:string[],onChange:(s:string)=>void,label:string)=><label className="grid gap-1 text-sm">{label}<select className="w-full rounded-md border bg-background p-2" value={value} onChange={e=>onChange(e.target.value)}>{options.map(s=><option key={s}>{s}</option>)}</select></label>;
 const flow=(steps:string[])=><div className="space-y-2">{steps.map((s,i)=><div key={s} className="space-y-2"><Card><CardContent className="text-sm"><span className="mr-2 text-muted-foreground">{i+1}.</span>{s}</CardContent></Card>{i<steps.length-1&&<ArrowDown className="mx-auto size-4 text-muted-foreground"/>}</div>)}</div>;
 return <div className="mx-auto max-w-[1200px] space-y-3">
 <p className="text-xs text-muted-foreground">Workflow design lab · fictional fixtures · no actual effects</p>
 <div className="flex gap-2">{(["Phone","Desktop"] as const).map(d=><Button key={d} size="sm" variant={device===d?"secondary":"outline"} onClick={()=>setDevice(d)}>{d}</Button>)}</div>
 <div className="flex flex-wrap gap-1">{galleries.map(g=><Button key={g} size="sm" variant={gallery===g?"secondary":"ghost"} onClick={()=>{setGallery(g);setNotice("")}}>{g}</Button>)}</div>
 <div className={"mx-auto rounded-2xl border bg-background p-4 "+(device==="Phone"?"max-w-[430px]":"max-w-[1050px]")}>
 {notice&&<p role="status" className="mb-3 rounded-lg border p-3 text-sm">{notice}</p>}
 {gallery==="Journeys"?<section className="space-y-3">
 {select(persona,Object.keys(journeys),p=>{setPersona(p);setStage(0)},"Persona")}
 <Card><CardContent><p className="text-xs text-muted-foreground">{journey.subtitle}</p>{title(journey.title)}</CardContent></Card>
 <div className="flex gap-1 overflow-x-auto">{journey.stages.map((s,i)=><Button key={s.title} size="sm" variant={stage===i?"secondary":"ghost"} onClick={()=>setStage(i)}>{s.title}</Button>)}</div>
 {title(journey.stages[stage].title)}{journey.stages[stage].rows.map(([n,d])=>row(n,d))}
 <div className="flex justify-between"><Button size="sm" variant="outline" disabled={stage===0} onClick={()=>setStage(s=>s-1)}><ArrowLeft/>Previous</Button><span className="self-center text-xs text-muted-foreground">{stage+1}/{journey.stages.length}</span><Button size="sm" variant="outline" disabled={stage===journey.stages.length-1} onClick={()=>setStage(s=>s+1)}>Next<ArrowRight/></Button></div>
 {persona==="Church"&&<Card><CardContent className="space-y-2">{select(partner,["Maria","Daniel","Elena"],setPartner,"Relationship")}<p className="text-sm">{partner==="Maria"?"Returning visitor · optional small-group invitation":partner==="Daniel"?"Serving member · confirm next shift":"First-time visitor · follow up only if consented"}</p><p className="text-xs text-muted-foreground">Known relationship milestones only, not a score.</p></CardContent></Card>}
 {persona==="Missionary"&&<Card><CardContent className="space-y-2"><p className="font-medium">David Anderson · fictional partner</p><p className="text-sm">Financial partner · Prayer partner · Volunteer</p><p className="text-sm">Recorded giving $1,200 · monthly commitment $100 (separate)</p><p className="text-xs text-muted-foreground">Only authorized financial fields visible in production.</p></CardContent></Card>}
 </section>:gallery==="Follow-up"?<section className="space-y-3">{title("Outreach to discipleship")}{flow(["Consented adult response","Restricted queue","Authorized counselor assigned","Permitted contact attempt","Consented church referral","Explicit community invitation acceptance","Foundations course","Ongoing voluntary relationship"])}<p className="text-xs text-muted-foreground">Each handoff requires current eligibility and approval; this is not a mandatory sequence. Real collection, sending and referral remain gated.</p></section>:gallery==="Shared records"?<section className="space-y-3">{title("One record, multiple views")}{select(view,["Project","Home","Calendar","Finance"],setView,"Context")}
 {view!=="Finance"&&<Card><CardContent className="space-y-2"><p className="text-xs text-muted-foreground">{sharedTask.id}</p><p className="font-semibold">{sharedTask.title}</p><p className="text-sm">{sharedTask.assignee}</p><Button variant="outline" onClick={()=>setTaskDone(s=>!s)}>{taskDone?<Check/>:null}{taskDone?"Done — reopen":"Mark complete"}</Button></CardContent></Card>}
 {(view==="Finance"||view==="Project")&&<Card><CardContent><p className="text-xs text-muted-foreground">{sharedExpense.id}</p><p className="font-semibold">Illustrative expense · {sharedExpense.currency} {sharedExpense.amount}</p><p className="text-xs text-muted-foreground">Same fixture in project and finance, no duplicate record.</p></CardContent></Card>}
 {sharedRecords.map(([n,d])=>row(n,d))}
 </section>:gallery==="Actions"?<section className="space-y-3">{title("Contextual actions")}{select(source,Object.keys(actions),setSource,"Source record")}{actions[source].map(a=><Button key={a} className="w-full justify-between" variant="outline" onClick={()=>setNotice(a+" — would open existing authorized editor with source context.")}>{a}<ChevronRight/></Button>)}<p className="text-xs text-muted-foreground">No actual action. Source and target permissions, plan and readiness rechecked by server.</p></section>:gallery==="Templates"?<section className="space-y-3">{title("Create from a template")}{select(template,Object.keys(templates),setTemplate,"Template")}{templates[template].map(t=><label key={t} className="flex items-center gap-2 rounded-md border p-3 text-sm"><input type="checkbox" checked={!excluded[template+t]} onChange={e=>setExcluded(old=>({...old,[template+t]:!e.target.checked}))}/>{t}</label>)}<Card><CardContent><p className="font-medium">{templates[template].filter(t=>!excluded[template+t]).length} selected components</p><p className="text-xs text-muted-foreground">Actual capacity and authorization must be checked before creation. No sends or publication from template.</p><Button size="sm" onClick={()=>setNotice("Draft manifest preview only; nothing created.")}>Preview draft manifest</Button></CardContent></Card></section>:gallery==="Automations"?<section className="space-y-3">{title("Universal workflow builder")}{select(trigger,Object.keys(recipes),t=>{setTrigger(t);setApproved(false)},"When this happens")}{flow([trigger,...recipes[trigger]])}<label className="flex gap-2 text-sm"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>Simulate human approval for this draft</label><Button disabled={!approved} onClick={()=>setNotice("Dry-run preview only. No automation enabled or executed.")}>Dry-run preview</Button><p className="text-xs text-muted-foreground">Paid user-configurable workflows do not gate mandatory domain invariants. No live side effects.</p></section>:gallery==="Handoffs"?<section className="space-y-3">{title("Accountable handoffs")}{select(caseState,["Unassigned","Assigned","Awaiting response","Accepted","Declined","Expired","Failed","Revoked"],setCaseState,"Fictional case state")}{row("Follow-up case",caseState)}{row("Accountable owner",caseState==="Unassigned"?"Restricted queue":"Authorized case worker (illustrative)")}{row("Next action",caseState==="Declined"||caseState==="Revoked"?"Stop contact, respect decision":caseState==="Failed"?"Review safe recovery":caseState==="Accepted"?"Confirm agreed next step":"Review authorization and actual status")}<p className="text-xs text-muted-foreground">Acceptance is not sending. General team access does not grant confidential case access.</p></section>:<section className="space-y-3">{title("Shared architecture")}<div className="grid grid-cols-2 gap-2">{[{n:"Projects",i:FolderKanban},{n:"People",i:UsersRound},{n:"Finance",i:Wallet},{n:"Events",i:CalendarDays},{n:"Learning",i:BookOpen},{n:"Content",i:FileText},{n:"Messages",i:MessageCircle},{n:"Connect",i:Waypoints}].map(a=><Card key={a.n}><CardContent className="flex items-center gap-2 text-sm"><a.i className="size-5"/>{a.n}</CardContent></Card>)}</div><ArrowDown className="mx-auto size-4"/><Card><CardContent className="text-center"><p className="font-semibold">Canonical records + typed relations</p><p className="text-xs text-muted-foreground">Shared application commands, events and projections</p></CardContent></Card><Card><CardContent className="flex items-center gap-2"><ShieldCheck/><p className="text-sm">Identity · Permissions · Consent · Quotas · Audit</p></CardContent></Card>{flow(["Plan","Equip","Fund","Reach","Connect","Disciple","Multiply","Review"])}</section>}
 </div></div>
}
