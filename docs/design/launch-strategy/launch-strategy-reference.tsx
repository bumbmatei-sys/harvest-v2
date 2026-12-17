"use client";
// Review-only planning gallery. Fictional data; no real release, telemetry, invitations, or billing.
import { useState } from "react";
import { ArrowDown, Bug, ChevronRight, ClipboardList, Gauge, Lightbulb, MessageCircle, Rocket, ShieldCheck, Sprout } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const priorities={
 P0:["Authentication and accounts","Security and privacy","Unified navigation","Performance","Shared records","Data recovery","Onboarding"],
 P1:["CRM","Projects and tasks","Events and teams","Giving records and budget","Communities","Free learning","Public identity","Approved publishing"],
 P2:["Additional inbox channels","Configurable automation","Directories","Advanced website tools","Contextual AI depth","Portable archives"],
 P3:["Enterprise","Advanced commerce","Secure offline intake","Complex integrations","Cross-organization reporting"]
} as const;
const phases=[
 ["Internal alpha","Founder and builders","Shared architecture and synthetic E2E"],
 ["Design partners","5–10 ministries","Observe meaningful independent tasks"],
 ["Closed beta","20–30 total ministries","Repeat usage, costs and support"],
 ["Early access","100 retained active ministries","Retention, recovery and scale"],
 ["Public launch","Open registration","Approved free launch gates"],
 ["Commercial growth","Paying ministries","Separate LLC, billing and provider approval"]
] as const;
const gates=[
 {name:"Security and privacy",items:["Tenant isolation verified","Sensitive-data policies implemented and reviewed","Permission and consent tests passed","Account deletion and retention operational"]},
 {name:"Product",items:["Unified navigation implemented","Core journeys pass end-to-end","Independent onboarding","No misleading feature entry points"]},
 {name:"Performance",items:["Mobile navigation meets measured targets","Large lists remain responsive","Network interruption and retry handled","No critical memory regressions"]},
 {name:"Infrastructure",items:["Backup restoration tested","Monitoring and alerts working","Staging and production isolated","Rollback tested"]},
 {name:"Business and support",items:["Pricing and plan limits validated for billing","Legal and provider gates satisfied for enabled scope","Support and incident ownership defined","Pilot feedback and release approval recorded"]}
];
const scenarios:Record<string,string[]>={
 Evangelist:["Create outreach project","Organize tasks and team","Prepare event and response form","Test permitted follow-up","Prepare ministry report"],
 Missionary:["Create mission trip","Import authorized partner records","Prepare fundraiser and budget","Record sample expense","Draft partner update"],
 Church:["Add church contacts","Create gathering","Schedule volunteers","Create discipleship community","Prepare visitor follow-up"],
 Creator:["Create free course","Add learning resources","Connect to community","Test student enrollment","Review learning progress"],
 Nonprofit:["Create initiative","Assign tasks and volunteers","Prepare funding goal","Record project expenses","Generate report"],
 Believer:["Find eligible church","View public profile","Choose community join","Access free course","Verify private notes stay private"],
 Minister:["Opt in to profile","Review visibility","Receive scoped inquiry","Accept or decline","Confirm separate assignment"]
};
const feedback=[{name:"Report a problem",desc:"Something is not working correctly",icon:Bug},{name:"Suggest improvement",desc:"Something could work better",icon:Lightbulb},{name:"Contact support",desc:"Get help with Harvest",icon:MessageCircle},{name:"What's new",desc:"Recent improvements and fixes",icon:Sprout},{name:"Known issues",desc:"Problems being addressed",icon:ClipboardList}];
const galleries=["Priorities","Phases","Readiness","Feedback","Pilot tasks","Dashboard","Acquisition","Economics","Growth","Execution"] as const;
type Gallery=typeof galleries[number];
const usd=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n);
export function acquisitionScenario(prospects:number,signup:number,activation:number,retention:number,paid:number){
 const signed=prospects*signup/100, activated=signed*activation/100, retained=activated*retention/100;
 const rate=signup/100*activation/100*retention/100;
 return {signed,activated,retained,paying:retained*paid/100,prospectsFor100:rate>0?Math.ceil(100/rate):null};
}
export function economicsScenario(active:number,conversion:number,freeCost:number,paidCost:number,fixed:number){
 const paid=Math.round(active*conversion/100), revenue=paid*30.5, expense=(active-paid)*freeCost+paid*paidCost+fixed;
 return {paid,revenue,expense,contribution:revenue-expense,annualized:revenue*12};
}
export default function LaunchStrategyReference(){
 const [device,setDevice]=useState<"Phone"|"Desktop">("Desktop");
 const [gallery,setGallery]=useState<Gallery>("Priorities");
 const [priority,setPriority]=useState<keyof typeof priorities>("P0");
 const [phase,setPhase]=useState(0);
 const [checked,setChecked]=useState<Record<string,boolean>>({});
 const [persona,setPersona]=useState("Evangelist");
 const [tasks,setTasks]=useState<Record<string,boolean>>({});
 const [notice,setNotice]=useState("");
 const [leads,setLeads]=useState(600);
 const [signup,setSignup]=useState(25);
 const [activate,setActivate]=useState(67);
 const [retain,setRetain]=useState(65);
 const [convert,setConvert]=useState(5);
 const [active,setActive]=useState(1000);
 const [paidConversion,setPaidConversion]=useState(5);
 const [freeCost,setFreeCost]=useState(.5);
 const [paidCost,setPaidCost]=useState(8);
 const [fixed,setFixed]=useState(500);
 const a=acquisitionScenario(leads,signup,activate,retain,convert);
 const e=economicsScenario(active,paidConversion,freeCost,paidCost,fixed);
 const total=gates.reduce((n,g)=>n+g.items.length,0);
 const complete=gates.reduce((n,g)=>n+g.items.filter(i=>checked[i]).length,0);
 const title=(s:string)=><h2 className="text-xl font-semibold tracking-tight">{s}</h2>;
 const row=(n:string,d:string)=><div key={n} className="flex items-center justify-between gap-2 border-b py-3"><div><p className="text-sm font-medium">{n}</p><p className="text-xs text-muted-foreground">{d}</p></div><ChevronRight className="size-4 shrink-0 text-muted-foreground"/></div>;
 const stat=(n:string,v:string)=><Card key={n}><CardContent><p className="text-xs text-muted-foreground">{n}</p><p className="text-2xl font-semibold">{v}</p></CardContent></Card>;
 const range=(label:string,value:number,set:(n:number)=>void,min:number,max:number,step:number,display:string)=><label className="grid gap-1 text-sm"><span className="flex justify-between gap-2"><span>{label}</span><strong>{display}</strong></span><input type="range" min={min} max={max} step={step} value={value} onChange={x=>set(Number(x.target.value))}/></label>;
 const flow=(steps:string[])=><div className="space-y-2">{steps.map((s,i)=><div className="space-y-2" key={s}><Card><CardContent className="text-center text-sm font-medium">{s}</CardContent></Card>{i<steps.length-1&&<ArrowDown className="mx-auto size-4"/>}</div>)}</div>;
 return <div className="mx-auto max-w-[1200px] space-y-3">
 <p className="text-xs text-muted-foreground">Launch strategy design lab · planning hypotheses and fictional fixtures · no release authorization</p>
 <div className="flex gap-2">{(["Phone","Desktop"] as const).map(d=><Button key={d} size="sm" variant={d===device?"secondary":"outline"} onClick={()=>setDevice(d)}>{d}</Button>)}</div>
 <div className="flex flex-wrap gap-1">{galleries.map(g=><Button key={g} size="sm" variant={gallery===g?"secondary":"ghost"} onClick={()=>{setGallery(g);setNotice("")}}>{g}</Button>)}</div>
 <div className={"mx-auto rounded-2xl border bg-background p-4 "+(device==="Phone"?"max-w-[430px]":"max-w-[1080px]")}>
 {notice&&<p role="status" className="mb-3 rounded-lg border p-3 text-sm">{notice}</p>}
 {gallery==="Priorities"?<section className="space-y-3">{title("Launch priorities")}<div className="flex gap-1">{(Object.keys(priorities) as (keyof typeof priorities)[]).map(p=><Button key={p} size="sm" variant={p===priority?"secondary":"outline"} onClick={()=>setPriority(p)}>{p}</Button>)}</div>{priorities[priority].map(n=>row(n,"Proposed depth; reconcile approved scope and readiness"))}<p className="text-xs text-muted-foreground">No approved requirement is silently removed.</p></section>
 :gallery==="Phases"?<section className="space-y-3">{title("Six gated release phases")}{phases.map(([n,c,d],i)=><button type="button" className={"block w-full rounded-lg border p-3 text-left "+(i===phase?"bg-muted":"")} key={n} onClick={()=>setPhase(i)}><p className="font-medium">{i+1}. {n}</p><p className="text-sm">{c}</p><p className="text-xs text-muted-foreground">{d}</p></button>)}<p className="text-sm">Selected: {phases[phase][0]} — readiness evidence, not a calendar date, controls progression.</p></section>
 :gallery==="Readiness"?<section className="space-y-3">{title("Release checklist")}<p className="font-semibold">{complete}/{total} example checks</p><progress className="w-full" max={total} value={complete}/>{gates.map(g=><div key={g.name} className="space-y-2"><h3 className="font-medium">{g.name}</h3>{g.items.map(i=><label key={i} className="flex gap-2 text-sm"><input type="checkbox" checked={!!checked[i]} onChange={x=>setChecked(old=>({...old,[i]:x.target.checked}))}/>{i}</label>)}</div>)}<p className="text-xs text-muted-foreground">A checked box is not evidence or approval. All applicable hard gates must pass; paid activation is separate.</p></section>
 :gallery==="Feedback"?<section className="space-y-3">{title("Harvest Beta")}{feedback.map(f=><button type="button" key={f.name} className="flex w-full items-center gap-3 border-b py-3 text-left" onClick={()=>setNotice(f.name+" — review-only preview; no submission.")}><f.icon className="size-5"/><span className="flex-1"><span className="block font-medium">{f.name}</span><span className="block text-xs text-muted-foreground">{f.desc}</span></span><ChevronRight className="size-4"/></button>)}<p className="text-xs text-muted-foreground">Optional screenshots and sanitized diagnostics require user review. No automatic confidential data.</p>{row("Sev0 critical","Stop affected functionality")}{row("Sev1 major","Fix before cohort expansion")}{row("Sev2/3","Triage maintenance and backlog")}</section>
 :gallery==="Pilot tasks"?<section className="space-y-3">{title("Pilot testing assignment")}<label className="grid gap-2 text-sm">Persona<select className="rounded-md border bg-background p-2" value={persona} onChange={x=>setPersona(x.target.value)}>{Object.keys(scenarios).map(s=><option key={s}>{s}</option>)}</select></label><p className="text-sm">{scenarios[persona].filter(t=>tasks[persona+t]).length}/{scenarios[persona].length} simulated independent completions</p>{scenarios[persona].map(t=><label key={t} className="flex gap-2 rounded-md border p-3 text-sm"><input type="checkbox" checked={!!tasks[persona+t]} onChange={x=>setTasks(old=>({...old,[persona+t]:x.target.checked}))}/>{t}</label>)}<p className="text-xs text-muted-foreground">Synthetic data for gated workflows. Actual sessions record evidence and assistance.</p></section>
 :gallery==="Dashboard"?<section className="space-y-3">{title("Founder dashboard")}<p className="text-xs text-muted-foreground">Fictional values — not connected to Harvest analytics</p><div className="grid grid-cols-2 gap-2">{[["Active ministries","68"],["Activation","72%"],["D7 retention","64%"],["Paid conversion","5%"],["Workflow success","94%"],["Critical unresolved","0"]].map(([n,v])=>stat(n,v))}</div><h3 className="font-medium">Illustrative active ministries</h3>{[5,10,17,25,39,52,68].map((v,i)=><div key={i} className="flex items-center gap-2 text-sm"><span>W{i+1}</span><progress className="flex-1" value={v} max={68}/><span>{v}</span></div>)}<p className="text-xs text-muted-foreground">Production uses approved aggregate metric definitions, denominators, actual freshness and permissions.</p></section>
 :gallery==="Acquisition"?<section className="space-y-3">{title("First 100 ministries")}<p className="text-sm">10 trusted relationships → 20 referrals → 70 networks/outreach</p>{stat("Expected retained",String(Math.round(a.retained)))}{stat("Prospects expected for 100",a.prospectsFor100?.toLocaleString()??"Not attainable at zero rate")}{[["Prospects",leads],["Registered",a.signed],["Activated",a.activated],["Retained",a.retained],["Paying after activation",a.paying]].map(([n,v])=><div key={String(n)} className="flex items-center gap-2 text-sm"><span className="flex-1">{n}</span><progress className="flex-1" value={Number(v)} max={leads}/><strong>{Math.round(Number(v))}</strong></div>)}{range("Prospects",leads,setLeads,100,3000,100,String(leads))}{range("Registration",signup,setSignup,5,80,1,signup+"%")}{range("Activation",activate,setActivate,10,100,1,activate+"%")}{range("Retention",retain,setRetain,10,100,1,retain+"%")}{range("Paid conversion",convert,setConvert,1,30,1,convert+"%")}<p className="text-xs text-muted-foreground">Expected values rounded for display; not a forecast or outreach action.</p></section>
 :gallery==="Economics"?<section className="space-y-3">{title("Illustrative unit economics")}{stat("Monthly contribution",usd(e.contribution))}<div className="grid grid-cols-2 gap-2">{stat("Subscription revenue",usd(e.revenue))}{stat("Modeled expenses",usd(e.expense))}{stat("Paying ministries",String(e.paid))}{stat("Annualized revenue",usd(e.annualized))}</div>{range("Active ministries",active,setActive,100,10000,100,active.toLocaleString())}{range("Paid conversion",paidConversion,setPaidConversion,1,20,1,paidConversion+"%")}{range("Free direct cost",freeCost,setFreeCost,.1,3,.1,usd(freeCost))}{range("Paid direct cost",paidCost,setPaidCost,2,25,1,usd(paidCost))}{range("Fixed monthly cost",fixed,setFixed,100,10000,100,usd(fixed))}<p className="text-xs text-muted-foreground">Assumed $30.50 weighted monthly price. Include free personal cost, support and moderation. Excludes discounts, acquisition, taxes and other unmodeled costs. No paid launch until approved.</p></section>
 :gallery==="Growth"?<section className="space-y-3">{title("Organic growth")}{flow(["Ministries join Harvest","Create eligible public pages","Visitors discover their ministry","Optional free personal accounts","Voluntary participation","More ministries discover Harvest"])}<Card><CardContent className="space-y-2 text-center"><Sprout className="mx-auto size-8"/><h3 className="text-xl font-semibold">Your ministry. Together in one place.</h3><p className="text-sm text-muted-foreground">Organize your work, reach people, build relationships and make disciples.</p><Button onClick={()=>setNotice("Marketing CTA preview only")}>Get started for free (concept)</Button><p className="text-xs text-muted-foreground">Advertise only available capabilities.</p></CardContent></Card></section>
 :<section className="space-y-3">{title("Consolidated execution")}<div className="grid grid-cols-2 gap-2">{[{n:"Product",i:Sprout},{n:"Reliability",i:Gauge},{n:"Infrastructure",i:ShieldCheck},{n:"Launch readiness",i:Rocket}].map(x=><Card key={x.n}><CardContent className="flex items-center gap-2 text-sm"><x.i className="size-5"/>{x.n}</CardContent></Card>)}</div>{flow(["Shared records and security","Unified UX and core workflows","Onboarding, public identity and data ownership","Approved pilot and commercial gates","Public launch"])}<h3 className="font-medium">Release environments</h3>{flow(["Development","PR preview","Synthetic staging","Approved restricted production pilot","Public production"])}<h3 className="font-medium">Founder time proposal</h3>{[["Customer relationships",30],["Direction",25],["Growth",20],["Testing",15],["Operations",10]].map(([n,v])=><div key={String(n)} className="flex items-center gap-2 text-sm"><span className="flex-1">{n}</span><progress className="flex-1" value={Number(v)} max={100}/><span>{v}%</span></div>)}<h3 className="font-medium">Milestones</h3>{["One coherent Harvest","10 satisfied ministries","30 active ministries","100 active/retained ministries","First 10 paying ministries","1,000 active ministries"].map(s=>row(s,"Evidence-based, no promised date"))}<p className="text-sm">Scope request → evidence of approved journey/security/adoption blocker → review; otherwise future backlog.</p><p className="text-xs text-muted-foreground">No autonomous release or activation.</p></section>}
 </div></div>
}
