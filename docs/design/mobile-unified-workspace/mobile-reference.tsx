"use client";

// Mobile-only design reference. No service calls, real data, production routes or persistence.
import { useState, useRef } from "react";
import type { ReactNode } from "react";
import { House, Waypoints, Inbox, Send, LayoutGrid, Sprout, Search, Bell, Plus, Sparkles, ChevronRight, ArrowLeft, Users, FolderKanban, CalendarDays, Wallet, FileText, Mail, MessageCircle, HeartHandshake, Globe, GraduationCap, ClipboardList, QrCode, Zap, Folder, ListChecks, BookOpen, Church, Megaphone, Presentation, Handshake, X, CircleCheck, Circle, ChartNoAxesCombined } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type Nav = "Home" | "Connect" | "Inbox" | "Publish" | "Manage";
type Row = [string, string];
type Task = { id: number; name: string; status: "To do" | "In progress" | "Done"; day: number; owner: string };
const navs = [
  { name: "Home", icon: House, sections: ["Today", "Calendar", "Activity"] },
  { name: "Connect", icon: Waypoints, sections: ["People", "Projects", "Communities", "Connections"] },
  { name: "Inbox", icon: Inbox, sections: ["All", "Email", "Social", "Team", "Communities"] },
  { name: "Publish", icon: Send, sections: ["Content", "Calendar", "Pages", "Analytics"] },
  { name: "Manage", icon: LayoutGrid, sections: ["Finance", "Products", "Files", "Automations", "Reports"] },
] as const;
const initialSections: Record<Nav,string> = { Home:"Today", Connect:"People", Inbox:"All", Publish:"Content", Manage:"Finance" };
const seedTasks: Task[] = [
  {id:1,name:"Prepare mission itinerary",status:"To do",day:16,owner:"MB"},
  {id:2,name:"Contact local pastors",status:"To do",day:18,owner:"LB"},
  {id:3,name:"Book accommodation",status:"In progress",day:17,owner:"LB"},
  {id:4,name:"Fundraising newsletter",status:"In progress",day:19,owner:"MB"},
  {id:5,name:"Confirm mission dates",status:"Done",day:14,owner:"MB"},
  {id:6,name:"Create ministry budget",status:"Done",day:15,owner:"LB"},
];
const projectTools = ["Overview","Tasks","Team","Events","Budget","People","Content","Files"];
const templates = [
  ["Blank project","Start from scratch",Folder],["Evangelistic crusade","Teams, registration, follow-up",Megaphone],
  ["Mission trip","Travel, preparation, budget",Globe],["Fundraising","Partners, goals, donations",HeartHandshake],
  ["Conference","Speakers, schedules, tickets",Presentation],["Church operations","Rotas, teams, recurring tasks",Church],
  ["Content planning","Editorial calendar and approvals",CalendarDays],["Discipleship program","Groups, sessions, resources",BookOpen],
  ["Local outreach","Registration and follow-up",Users],
] as const;
const roleMetrics: Record<string,Row[]> = {
  Evangelist:[["New believers","128"],["Follow-ups due","14"],["Upcoming outreaches","3"],["Mission funding","72%"]],
  Pastor:[["Community members","248"],["Pastoral follow-ups","8"],["Volunteer teams","6"],["Upcoming services","4"]],
  Finance:[["Monthly income","$14,850"],["Expenses","$4,200"],["Active pledges","32"],["Pending approvals","5"]],
  "Content manager":[["Scheduled posts","24"],["Drafts awaiting review","6"],["Monthly impressions","42.8k"],["Unread messages","18"]],
};
const lists: Record<string,Row[]> = {
  "Home/Calendar":[["09:00 — Team prayer","Today · event"],["14:30 — Leadership meeting","Today · calendar"],["18:00 — Newsletter publication","Tomorrow · content"]],
  "Home/Activity":[["New donation received","Daniel Pop · €250"],["New community member","Discipleship"],["Registration submitted","Christmas outreach"]],
  "Connect/People":[["Maria Ionescu","Partner · Volunteer · Subscriber · Student"],["Daniel Pop","Monthly partner · Team leader"],["Hope Church","Partner organization"],["Andrei Stan","New contact · Follow-up due"],["Elena David","Student · Community member"]],
  "Connect/Projects":[["Tanzania 2027","Mission trip · Active"],["Christmas outreach","Local outreach · Active"],["Ministry partnerships","Fundraising · Active"],["Content strategy","Internal project · Draft"],["November outreach","Completed"]],
  "Connect/Communities":[["Discipleship","148 members · 3 channels"],["Prayer Room","48 members · 2 channels"],["Ministry team","12 members · 4 channels"]],
  "Connect/Connections":[["Outreach registration","Form · 42 responses"],["Salvation response QR","128 scans · 46 responses"],["New believers","14 open follow-up cases"],["Newsletter registration","Form · 840 subscribers"]],
  "Inbox/All":[["Daniel Pop","Email · Re: Ministry partnership · Unread"],["Maria Ionescu","Social · I'd love to join the mission trip! · Unread · Assigned"],["Outreach team","Team · Tomorrow's meeting is confirmed."],["Discipleship","Communities · Can we discuss the lesson?"],["Hope Church","Email · Thank you for sharing your vision."]],
  "Publish/Content":[["Christmas ministry update","Newsletter · Scheduled"],["What God did in Germany","Instagram & Facebook · Draft"],["Why partners, not donors?","Website article · Published"],["Tanzania 2027 announcement","Social · Awaiting approval"]],
  "Publish/Calendar":[["Dec 15 · 18:00","Instagram — Ministry update"],["Dec 16 · 09:00","Newsletter — Christmas update"],["Dec 18 · 12:00","Website — Mission announcement"]],
  "Publish/Pages":[["Ministry website","Published"],["Link in bio","Published · 248 visits"],["Tanzania landing page","Draft"],["Giving page","Published"]],
  "Manage/Finance":[["Daniel Pop","Donation · Today · +$250"],["Bible study guide","Product sale · Today · +$19"],["Mission accommodation","Expense · Yesterday · −$420"],["Monthly partnership","Donation · Yesterday · +$100"]],
  "Manage/Products":[["Foundations of Faith","Course · 82 students"],["Prayer guide","Digital resource · Published"],["Discipleship membership","Membership · 48 members"],["Coaching session","Coaching · Bookable"],["Pottery workshop","Workshop · Registration"],["Welcome guide","Free resource"]],
  "Manage/Files":[["Mission itinerary","PDF · Edited today"],["Ministry budget 2027","Spreadsheet · Yesterday"],["Outreach materials","Folder · 24 files"],["Ministry vision","Document · Dec 10"]],
  "Manage/Automations":[["New believer follow-up","Active · 42 runs"],["Welcome email sequence","Active · 128 runs"],["Instagram keyword reply","Active · 62 runs"]],
  "Manage/Reports":[["Ministry performance","Global metrics"],["Finance report","Income and expenses"],["Relationship report","Contacts and follow-ups"]],
};
const projectRows: Record<string,Row[]> = {
  Team:[["Mission leadership","2 members"],["Evangelism","5 members"],["Logistics","3 members"],["Follow-up","2 members"]],
  Events:[["Team preparation","April 15"],["Departure","April 17"],["School outreach","April 20"],["Village outreach","April 24"]],
  Budget:[["Travel","$2,400"],["Accommodation","$1,800"],["Ministry supplies","$600"]],
  People:[["Registration forms","2 active forms"],["QR codes & links","3 active links"],["Responses","View submissions"],["Follow-up","Assigned discipleship cases"]],
  Content:[["Mission announcement","Scheduled"],["Fundraising newsletter","Draft"],["Prayer update","Published"]],
  Files:[["Mission itinerary.pdf","PDF"],["Team contact list","Spreadsheet"],["Mission strategy","Document"],["Outreach materials","Folder"]],
};
const globalMetrics: Row[] = [["People reached","24,800"],["New connections","128"],["Donations","$8,450"],["Course completions","86"],["Follow-ups completed","42"],["Tasks completed","94"]];
const workflow = ["Salvation form submitted","Create or update verified contact","Send consent-aware welcome","Invite to discipleship community","Grant allowed course access","Assign follow-up to team member","Wait 3 days","Send permitted personal check-in"];
const workspaceTemplates: Row[] = [["Church","Rotas, groups, giving, Sunday services"],["Evangelistic ministry","Crusades, QR registration, follow-up"],["Missionary","Projects, partners, newsletters, travel budgets"],["Christian educator","Courses, coaching, memberships"],["Nonprofit organization","Donors, fundraising, volunteers, reports"]];
const aiActions: Record<string,string> = {Home:"Prepare daily briefing",Connect:"Summarize relationship or project history",Inbox:"Draft a reply",Publish:"Repurpose content across platforms",Manage:"Explain financial trends or draft a resource"};
const architecture = ["People","Tasks","Events","Content","Finance","Messaging","Forms","Resources","Automations","Reporting"];
function Heading({children}:{children:ReactNode}) {return <h2 className="text-xl font-semibold tracking-tight">{children}</h2>}
function Muted({children}:{children:ReactNode}) {return <p className="text-xs text-muted-foreground">{children}</p>}
function Pills({items,value,onChange}:{items:readonly string[];value:string;onChange:(s:string)=>void}) {
  return <div className="flex gap-1 overflow-x-auto py-1" role="group" aria-label="Select view">{items.map(s=><Button key={s} size="responsive" className="rounded-full px-3" variant={value===s?"secondary":"ghost"} aria-pressed={value===s} onClick={()=>onChange(s)}>{s}</Button>)}</div>
}
function Metrics({rows,charts=false}:{rows:Row[];charts?:boolean}) {
 return <div className="grid grid-cols-2 gap-2">{rows.map(([n,v],i)=><Card key={n} className="gap-1 py-3"><CardContent className="space-y-1 px-3"><Muted>{n}</Muted><p className="text-xl font-semibold tabular-nums">{v}</p>{charts&&<svg aria-label="Illustrative trend" role="img" viewBox="0 0 120 30" className="h-7 w-full text-primary"><polyline points={"0,25 20,19 40,"+(22-i)+" 60,12 80,15 100,6 120,3"} fill="none" stroke="currentColor" strokeWidth="2"/></svg>}</CardContent></Card>)}</div>
}
function Rows({rows,onOpen}:{rows:Row[];onOpen?:(r:Row)=>void}) {
 return <div className="divide-y">{rows.length===0&&<Muted>No matching records.</Muted>}{rows.map((r,i)=><div key={r[0]+i} className="flex min-h-14 items-center gap-3 py-2"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted"><FileText className="size-4"/></span><div className="min-w-0 flex-1"><p className="text-sm font-medium">{r[0]}</p><Muted>{r[1]}</Muted></div>{onOpen&&<Button variant="ghost" size="icon-responsive" aria-label={"Open "+r[0]} onClick={()=>onOpen(r)}><ChevronRight/></Button>}</div>)}</div>
}
function TaskViews({tasks,setTasks}:{tasks:Task[];setTasks:(v:Task[])=>void}) {
 const [view,setView]=useState("Board");
 const move=(t:Task)=>setTasks(tasks.map(x=>x.id===t.id?{...x,status:t.status==="Done"?"To do":t.status==="To do"?"In progress":"Done"}:x));
 const taskButton=(t:Task)=><Button key={t.id} variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" onClick={()=>move(t)}>{t.status==="Done"?<CircleCheck/>:<Circle/>}<span>{t.name}<span className="block text-xs text-muted-foreground">Dec {t.day} · {t.owner}</span></span></Button>;
 return <div className="space-y-3"><Pills items={["List","Board","Calendar","Table"]} value={view} onChange={setView}/><Muted>Tap a task to advance its status. All views use the same local records.</Muted>
 {view==="Board"?<div className="grid grid-cols-3 gap-1">{(["To do","In progress","Done"] as const).map(s=><div key={s} className="min-w-0 space-y-2 rounded-lg bg-muted p-1"><p className="text-xs font-medium">{s}</p>{tasks.filter(t=>t.status===s).map(taskButton)}</div>)}</div>:view==="Calendar"?<div className="grid grid-cols-2 gap-2">{[14,15,16,17,18,19,20].map(d=><div key={d} className="min-h-20 rounded-lg border p-2"><Muted>Dec {d}</Muted>{tasks.filter(t=>t.day===d).map(taskButton)}</div>)}</div>:view==="Table"?<table className="w-full text-left text-xs"><thead><tr><th>Task</th><th>Status</th><th>Due</th></tr></thead><tbody>{tasks.map(t=><tr key={t.id} className="border-t"><td><Button variant="ghost" className="h-auto min-h-11 whitespace-normal text-left" onClick={()=>move(t)}>{t.name}</Button></td><td>{t.status}</td><td>{t.day}</td></tr>)}</tbody></table>:<div className="space-y-2">{tasks.map(taskButton)}</div>}
 <Muted>{tasks.filter(t=>t.status==="Done").length}/{tasks.length} done · same records in Home and Projects</Muted></div>
}
export default function UnifiedMobileReference() {
 const [nav,setNav]=useState<Nav>("Home");
 const [sections,setSections]=useState(initialSections);
 const section=sections[nav];
 const [detail,setDetail]=useState<Row|null>(null);
 const [overlay,setOverlay]=useState("");
 const [query,setQuery]=useState("");
 const [filters,setFilters]=useState<Record<string,string>>({});
 const [tasks,setTasks]=useState(seedTasks);
 const [role,setRole]=useState("Evangelist");
 const [projectTab,setProjectTab]=useState("Overview");
 const [projectName,setProjectName]=useState("Tanzania 2027");
 const [tools,setTools]=useState(projectTools);
 const [notice,setNotice]=useState("");
 const [gallery,setGallery]=useState("App");
 const [createQuery,setCreateQuery]=useState("");
 const [extraProjects,setExtraProjects]=useState<Row[]>([]);
 const [showMetrics,setShowMetrics]=useState(true);
 const scroll=useRef<HTMLDivElement>(null);
 const positions=useRef<Record<string,number>>({});
 const key=nav+"/"+section;
 const filter=filters[key]??"All";
 const switchTo=(n:Nav,s?:string)=>{positions.current[key]=scroll.current?.scrollTop??0;setNav(n);if(s)setSections(old=>({...old,[n]:s}));setDetail(null);setOverlay("");setQuery("");const target=n+"/"+(s??sections[n]);requestAnimationFrame(()=>{if(scroll.current)scroll.current.scrollTop=positions.current[target]??0;});};
 const open=(r:Row)=>{setDetail(r);setProjectTab("Overview");if(nav==="Connect"&&section==="Projects"){setProjectName(r[0]);setTools(projectTools);}};
 const selectFilter=(s:string)=>setFilters(old=>({...old,[key]:s}));
 const context=detail&&nav==="Connect"&&section==="Projects"?projectName:detail?.[0]??section;
 const isProject=!!detail&&nav==="Connect"&&section==="Projects";
 const isPerson=!!detail&&nav==="Connect"&&section==="People";
 const isMessage=!!detail&&nav==="Inbox";
 const isWorkflow=!!detail&&nav==="Manage"&&section==="Automations";
 const openTemplates=()=>{setOverlay("Project templates");setNotice("");};
 const chooseTemplate=(name:string)=>{const title=name==="Mission trip"?"Tanzania 2027":name+" draft";setNav("Connect");setSections(old=>({...old,Connect:"Projects"}));setExtraProjects(old=>[...old,[title,name+" · Draft"]]);setProjectName(title);setTools(name==="Blank project"?["Overview","Tasks","Team"]:projectTools);setProjectTab("Overview");setDetail([title,name+" · Draft"]);setOverlay("");};
 const filterOptions=key==="Connect/People"?["All","Partner","Volunteer","Student","New"]:key==="Connect/Projects"?["All","Active","Draft","Completed"]:nav==="Inbox"?["All","Unread","Assigned"]:key==="Publish/Content"?["All","Draft","Scheduled","Published"]:key==="Manage/Finance"?["All","Donation","Product sale","Expense"]:["All"];
 let rows=nav==="Inbox"?(lists["Inbox/All"]??[]).filter(r=>section==="All"||r[1].startsWith(section)):lists[key]??[];
 if(key==="Connect/Projects")rows=[...rows,...extraProjects];
 rows=rows.filter(r=>(filter==="All"||r.join(" ").toLowerCase().includes(filter.toLowerCase()))&&r.join(" ").toLowerCase().includes(query.toLowerCase()));
 const action=(name:string)=>{setNotice(name+" — simulated for "+context);setOverlay("");};
 const renderWorkflow=()=> <div className="space-y-2">{workflow.map((w,i)=><div key={w}><Card className="py-2"><CardContent className="flex items-center gap-2 px-3 text-sm"><Zap className="size-4"/>{w}</CardContent></Card>{i<workflow.length-1&&<p className="text-center text-muted-foreground">↓</p>}</div>)}<Button className="w-full" onClick={()=>setNotice("Simulation only: 8 steps previewed; nothing sent.")}>Preview automation</Button></div>;
 const templateGrid=()=> <div className="grid grid-cols-2 gap-2">{templates.map(([name,desc,Icon])=><Button key={name} variant="outline" className="h-auto min-h-24 flex-col items-start whitespace-normal p-3 text-left" onClick={()=>chooseTemplate(name)}><Icon className="size-6"/>{name}<span className="text-xs font-normal text-muted-foreground">{desc}</span></Button>)}</div>;
 const analytics=()=> <><Heading>Ministry overview</Heading><Muted>Last 30 days · illustrative metrics</Muted><Metrics rows={globalMetrics} charts/></>;
 const workspacePresets=()=> <><Heading>Workspace templates</Heading><Rows rows={workspaceTemplates} onOpen={r=>setNotice("Preview preset: "+r[0]+" — no workspace changed.")}/></>;
 const renderCreate=()=> <><Heading>Create</Heading><Input type="search" aria-label="Search creation actions" placeholder="What would you like to create?" value={createQuery} onChange={e=>setCreateQuery(e.target.value)}/><Muted>In {context}</Muted><div className="grid grid-cols-2 gap-2">{["Task","Event","Expense","Contact","Project","Content","Document","Community","Fundraiser","Course","Form","Automation"].filter(n=>n.toLowerCase().includes(createQuery.toLowerCase())).map(n=><Button key={n} variant="outline" size="responsive" onClick={()=>n==="Project"?openTemplates():action("Create "+n)}><Plus/>{n}</Button>)}</div></>;
 return <div className="mx-auto max-w-[430px] space-y-3 text-foreground">
 <div className="space-y-1"><Muted>Mobile design lab · sample data · no network actions</Muted><Pills items={["App","Analytics","Templates","Disclosure","Role presets","Automation","Architecture","Interactions","Priorities"]} value={gallery} onChange={setGallery}/></div>
 <div className="flex h-[min(804px,90dvh)] min-h-[480px] flex-col overflow-hidden rounded-3xl border bg-background shadow-sm">
 <header className="shrink-0 space-y-1 border-b p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
 <div className="flex items-center gap-2">{detail||overlay?<Button variant="ghost" size="icon-responsive" aria-label="Back" onClick={()=>overlay?setOverlay(""):setDetail(null)}><ArrowLeft/></Button>:<Sprout className="size-6"/>}<h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{overlay||detail?.[0]||nav}</h1><Button variant="ghost" size="icon-responsive" aria-label="Global search" onClick={()=>setOverlay("Search")}><Search/></Button><Button variant="ghost" size="icon-responsive" aria-label="Notifications" onClick={()=>setOverlay("Notifications")}><Bell/></Button></div>
 {!detail&&!overlay&&gallery==="App"&&<Pills items={navs.find(n=>n.name===nav)?.sections??[]} value={section} onChange={s=>switchTo(nav,s)}/>}
 </header>
 <main ref={scroll} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3" aria-label="Mobile reference content">
 {notice&&<div role="status" className="flex items-center gap-2 rounded-lg border p-2 text-sm"><span className="flex-1">{notice}</span><Button variant="ghost" size="icon-responsive" aria-label="Dismiss message" onClick={()=>setNotice("")}><X/></Button></div>}
 {overlay==="Create"?renderCreate():overlay==="Project templates"?templateGrid():overlay==="AI"?<><Heading>Ask Harvest</Heading><Muted>Context: {context}</Muted><Button variant="outline" onClick={()=>action(aiActions[nav])}>{aiActions[nav]}</Button><Input placeholder="Ask about this workspace" aria-label="Ask Harvest"/><Muted>Illustrative assistant; no model connected.</Muted></>:overlay==="Search"?<><Input type="search" aria-label="Search sample records" value={query} onChange={e=>setQuery(e.target.value)}/><Rows rows={Object.values(lists).flat().filter(r=>query&&r.join(" ").toLowerCase().includes(query.toLowerCase())).slice(0,12)} onOpen={r=>action("Open "+r[0])}/></>:overlay==="Notifications"?<Rows rows={lists["Home/Activity"]??[]} onOpen={r=>action(r[0])}/>:gallery!=="App"?(
 gallery==="Analytics"?analytics():gallery==="Templates"?workspacePresets():gallery==="Disclosure"?<><Heading>Progressive disclosure</Heading><div className="grid grid-cols-2 gap-2">{[["Sunday outreach",["Overview","Tasks","Team"]],["International crusade",projectTools]].map(([name,items])=><Card key={String(name)}><CardContent className="space-y-2 px-3"><h3 className="font-medium">{name}</h3>{(items as string[]).map(t=><p key={t} className="text-sm">{t}</p>)}<Button variant="outline" size="responsive" onClick={openTemplates}>Add tools</Button></CardContent></Card>)}</div></>:gallery==="Role presets"?<><Heading>Personalized overview</Heading><Pills items={Object.keys(roleMetrics)} value={role} onChange={setRole}/><Metrics rows={roleMetrics[role]??[]}/><Button variant="outline" onClick={()=>setShowMetrics(x=>!x)}>{showMetrics?"Hide":"Show"} Home metrics</Button></>:gallery==="Automation"?renderWorkflow():gallery==="Architecture"?<><Heading>Shared architecture</Heading><div className="grid grid-cols-5 gap-1">{navs.map(n=><div key={n.name} className="rounded border p-1 text-center text-xs">{n.name}</div>)}</div><p className="text-center">↓</p><Card><CardContent className="text-center">Contextual views · Projects · Profiles · Communities</CardContent></Card><p className="text-center">↓</p><div className="grid grid-cols-3 gap-2">{architecture.map(a=><div key={a} className="rounded-lg border p-2 text-center text-xs">{a}</div>)}</div><p className="text-center">↓</p><Card><CardContent>Auth / RLS · Search · Notifications · Audit · AI · Storage</CardContent></Card></>:gallery==="Interactions"?<><Heading>Universal interactions</Heading><Rows rows={[["Tap","Open record"],["Long press","Quick actions"],["Swipe","Primary section where safe"],["Back","Restore position"],["Create","Inherit context"],["Filters / views","Save and restore"],["Editing","Shared editor and save behavior"],["Offline","Pending state, sync and conflicts"]]}/><Heading>Old vs new navigation</Heading><div className="grid grid-cols-2 gap-2">{["Three layers: top + secondary dock + bottom","Two layers: top + bottom"].map(s=><Card key={s}><CardContent className="space-y-3 px-2"><Muted>{s}</Muted><div className="rounded border p-2 text-xs">Top sections</div><div className="h-24 rounded bg-muted p-2 text-xs">Working surface</div>{s.startsWith("Three")&&<div className="rounded border p-2 text-xs">Secondary dock</div>}<div className="rounded border p-2 text-xs">Bottom nav</div></CardContent></Card>)}</div></>:<><Heading>Proposed priorities</Heading><Rows rows={[["1. Projects / campaigns / tasks","Very high"],["2. Unified people","Very high"],["3. Mobile navigation","Very high"],["4. Inbox / publishing","High"],["5. Calendar / forms / links","High"],["6. Finance / resources","High"],["7. Automations / templates / AI","High"],["Cross-cutting","Performance, accessibility, offline, permissions"]]}/></>
 ):isProject?<><Card className="bg-muted"><CardContent className="space-y-2"><Globe/><Heading>{projectName}</Heading><Muted>{detail[1]}</Muted><div className="h-2 overflow-hidden rounded-full bg-background"><div className="h-full bg-primary" style={{width:tasks.filter(t=>t.status==="Done").length/tasks.length*100+"%"}}/></div></CardContent></Card><Pills items={tools} value={projectTab} onChange={setProjectTab}/>{projectTab==="Overview"?<><Metrics rows={[["Tasks completed",tasks.filter(t=>t.status==="Done").length+"/"+tasks.length],["Team members","12"],["Funding raised","$8,400"],["Upcoming events","4"]]}/><Heading>Upcoming milestones</Heading><Rows rows={[["Confirm accommodation","January 15"],["Complete fundraising","March 31"],["Team departure","April 17"]]}/><Button variant="outline" onClick={()=>setTools(projectTools)}>Add all optional tools</Button></>:projectTab==="Tasks"?<TaskViews tasks={tasks} setTasks={setTasks}/>:<>{projectTab==="Budget"&&<><Metrics rows={[["Raised","$8,400"],["Goal","$12,000"]]}/><div className="h-2 rounded bg-muted"><div className="h-2 w-[70%] rounded bg-primary"/></div></>}<Rows rows={projectRows[projectTab]??[]} onOpen={r=>action("Open "+r[0])}/></>}</>:isPerson?<><div className="flex items-center gap-3"><span className="grid size-14 place-items-center rounded-full bg-muted font-semibold">{detail[0].split(" ").map(w=>w[0]).join("")}</span><div><Heading>{detail[0]}</Heading><Muted>Contact since March 2026</Muted></div></div><div className="flex flex-wrap gap-1">{["Partner","Volunteer","Subscriber","Student"].map(s=><Badge key={s} variant="outline">{s}</Badge>)}</div><Metrics rows={[["Lifetime giving","€1,250"],["Projects","3"],["Courses","2"],["Communities","4"]]}/><Heading>Relationship timeline</Heading><Rows rows={[["Monthly donation received","Today · €100"],["Completed Foundations of Faith","December 10"],["Replied to ministry newsletter","December 8"],["Joined outreach team","December 2"]]}/><Button variant="outline" onClick={()=>setOverlay("Create")}>Create linked record</Button></>:isMessage?<><Muted>{detail[1]}</Muted><Card><CardContent>Hi! I would love to join your mission trip to Tanzania. How can I register?</CardContent></Card><Heading>Contextual actions</Heading>{["Add to contacts","Create follow-up task","Add to project","Invite to community","Schedule a meeting","Draft a reply"].map(a=><Button key={a} variant="outline" className="w-full justify-start" size="responsive" onClick={()=>action(a)}>{a}<ChevronRight className="ml-auto"/></Button>)}</>:isWorkflow?renderWorkflow():detail?<><Heading>{detail[0]}</Heading><Muted>{detail[1]}</Muted><Rows rows={[["Details","Linked shared record"],["Activity","Record timeline"],["Analytics","Individual record metrics"],["Files","Related resources"]]} onOpen={r=>action(r[0])}/><Button variant="outline" onClick={()=>setOverlay("Create")}>Create linked record</Button></>:key==="Home/Today"?<><Heading>Good morning, Matei.</Heading><Muted>Tuesday, December 15 · sample date</Muted><Heading>Needs attention</Heading><Rows rows={[["3 people need follow-up","Christmas outreach"],["2 unanswered messages","Ministry partnerships"],["Newsletter awaiting approval","Publishing"]]} onOpen={r=>action(r[0])}/><Heading>Today's schedule</Heading><Rows rows={lists["Home/Calendar"]??[]}/><Heading>My tasks</Heading><TaskViews tasks={tasks} setTasks={setTasks}/><Heading>Continue working</Heading><Rows rows={[["Tanzania 2027","Project"],["Ministry vision document","File"],["Christmas newsletter draft","Content"]]} onOpen={r=>r[0]==="Tanzania 2027"?(switchTo("Connect","Projects"),setDetail(r),setProjectName(r[0])):action(r[0])}/>{showMetrics&&<><Heading>Ministry performance</Heading><Metrics rows={roleMetrics[role]??[]}/><Button variant="ghost" onClick={()=>setGallery("Analytics")}>All analytics</Button></>}</>:key==="Publish/Analytics"?<><Heading>Content performance</Heading><Metrics rows={[["Total impressions","24.8k"],["Engagements","1,842"]]} charts/><Rows rows={[["Instagram","12,400 impressions"],["Facebook","8,200 impressions"],["Newsletter","42% open rate"],["Website","1,240 visits"]]}/></>:<><div className="flex items-center justify-between"><Heading>{nav==="Inbox"&&section==="All"?"All conversations":section}</Heading>{key==="Connect/Projects"&&<Button size="icon-responsive" aria-label="New project" onClick={openTemplates}><Plus/></Button>}</div>{key==="Manage/Finance"&&<><Muted>December 2026 · USD</Muted><p className="text-3xl font-semibold">$12,680.00</p><Metrics rows={[["Income","$8,450"],["Expenses","$2,180"]]}/><Heading>Income mix</Heading>{[["Donations",9000],["Product sales",3200],["Memberships",1850],["Event tickets",800]].map(([n,v])=><div key={n} className="space-y-1"><div className="flex justify-between text-xs"><span>{n}</span><span>${Number(v).toLocaleString()}</span></div><div className="h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{width:Number(v)/14850*100+"%"}}/></div></div>)}<Muted>Income mix is a separate illustrative reporting period.</Muted><Pills items={["Transactions","Fundraising","Funds","Budgets","Payouts","Reports"]} value="Transactions" onChange={s=>setNotice(s+" — contextual finance view")}/><Heading>Recent transactions</Heading></>}{filterOptions.length>1&&<Pills items={filterOptions} value={filter} onChange={selectFilter}/>}<Input type="search" aria-label={"Search "+section} placeholder={"Search "+section.toLowerCase()} value={query} onChange={e=>setQuery(e.target.value)}/><Rows rows={rows} onOpen={open}/>{key==="Publish/Content"&&<div className="rounded-lg border p-3"><Muted>Shared publishing workflow</Muted><p className="text-sm">Draft → Review → Schedule → Publish → Measure</p></div>}{key==="Connect/People"&&<Button variant="outline" onClick={()=>setNotice("Saved view: "+filter)}>Save current view</Button>}</>}
 </main>
 <footer className="shrink-0 space-y-2 border-t p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"><div className="flex justify-end gap-2"><Button variant="outline" size="icon-responsive" aria-label="AI assistant" className="rounded-full" onClick={()=>setOverlay("AI")}><Sparkles/></Button><Button size="icon-responsive" aria-label="Create anything" className="rounded-full" onClick={()=>{setCreateQuery("");setOverlay("Create")}}><Plus/></Button></div><nav className="grid grid-cols-5 gap-0 rounded-full border bg-card p-1" aria-label="Main navigation">{navs.map(n=><Button key={n.name} variant={nav===n.name?"secondary":"ghost"} className="h-14 min-w-0 flex-col gap-1 rounded-full px-0 text-[10px]" aria-current={nav===n.name?"page":undefined} onClick={()=>{setGallery("App");switchTo(n.name)}}><n.icon className="size-5"/>{n.name}</Button>)}</nav></footer>
 </div></div>
}
