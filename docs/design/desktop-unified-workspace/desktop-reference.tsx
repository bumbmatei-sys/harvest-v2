"use client";

// Desktop-only design reference. No service calls, real data, persistence or production routes.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { House, Waypoints, Inbox, Send, LayoutGrid, Sprout, Search, Bell, Plus, Sparkles, ChevronRight, PanelLeft, PanelRight, X, Star, Compass, Globe, CalendarDays, List, Columns3, Table2, FileText, ArrowUpRight, Mail, MessageCircle, Circle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type Area = "Home" | "Connect" | "Inbox" | "Publish" | "Manage";
type Row = { id:string; name:string; type:string; status:string; meta:string };
type Task = {id:string; name:string; status:"To do"|"In progress"|"Done"; due:string; owner:string};
const nav = [
 {name:"Home",icon:House,pages:["Today","My tasks","Calendar","Activity"]},
 {name:"Connect",icon:Waypoints,pages:["People","Projects","Communities","Connections"]},
 {name:"Inbox",icon:Inbox,pages:["All messages","Email","Social","Team","Communities"]},
 {name:"Publish",icon:Send,pages:["Content","Calendar","Pages","Analytics"]},
 {name:"Manage",icon:LayoutGrid,pages:["Finance","Products","Files","Automations","Reports"]},
] as const;
const initial: Record<Area,string> = {Home:"Today",Connect:"People",Inbox:"All messages",Publish:"Content",Manage:"Finance"};
const rows: Record<string,Row[]> = {};
function seed(key:string, data:string[][]) {
 rows[key]=data.map(([name,type,status,meta],i)=>({id:key+"-"+i,name,type,status,meta}));
}
seed("Connect/Projects",[["Tanzania 2027","Mission trip","Active","65%"],["Christmas outreach","Local outreach","Active","82%"],["Ministry partnerships","Fundraising","Active","40%"],["Content strategy","Internal project","Draft","20%"]]);
seed("Connect/People",[["Maria Ionescu","Partner · Volunteer · Student","Active","€1,250 lifetime giving"],["Daniel Pop","Donor · Team leader","Active","Monthly partner"],["Hope Church","Organization","Active","Partner"],["Andrei Stan","Contact","New","Follow-up due"],["Elena David","Student","Active","Community member"]]);
seed("Connect/Communities",[["Discipleship","148 members","Active","3 channels"],["Prayer Room","48 members","Active","2 channels"],["Ministry team","12 members","Active","4 channels"]]);
seed("Connect/Connections",[["Salvation QR","Registration","Active","46 responses"],["New believers","Follow-up","Open","14 cases"],["Outreach registration","Form","Active","42 responses"]]);
seed("Inbox/All messages",[["Daniel Pop","Email","Unread","Re: Ministry partnership"],["Maria Ionescu","Social","Unread","I'd love to join the mission trip!"],["Outreach team","Team","Read","Tomorrow's meeting is confirmed."],["Discipleship","Communities","Read","Can we discuss the lesson?"]]);
seed("Publish/Content",[["Christmas update","Newsletter","Scheduled","Dec 16"],["Germany testimony","Social","Draft","Dec 18"],["Why partners?","Article","Published","Dec 11"]]);
seed("Publish/Calendar",[["Christmas update","Newsletter","Scheduled","Dec 16 · 09:00"],["Germany testimony","Social","Draft","Dec 18 · 12:00"]]);
seed("Publish/Pages",[["Ministry website","Website","Published","1,240 visits"],["Link in bio","Public page","Published","248 visits"],["Tanzania landing page","Project page","Draft","Private"]]);
seed("Manage/Finance",[["Monthly partnership","Donation","Received","$250"],["Bible study guide","Sale","Received","$19"],["Accommodation","Expense","Paid","−$420"]]);
seed("Manage/Products",[["Foundations of Faith","Course","Published","82 students"],["Prayer guide","Digital resource","Published","Download"],["Discipleship membership","Membership","Active","48 members"],["Coaching session","Coaching","Active","Bookable"]]);
seed("Manage/Files",[["Ministry vision","Document","Draft","Edited today"],["Mission itinerary","PDF","Ready","Edited today"],["Ministry budget","Spreadsheet","Ready","Yesterday"]]);
seed("Manage/Automations",[["New believer follow-up","Workflow","Active","42 runs"],["Welcome email sequence","Workflow","Active","128 runs"]]);
seed("Manage/Reports",[["Ministry performance","Global","Ready","Last 30 days"],["Finance report","Finance","Ready","December"],["Relationship report","People","Ready","Last 30 days"]]);
seed("Home/Today",[["Review mission budget","Task","Due today","Tanzania"],["Call ministry partner","Follow-up","Due today","Partners"],["Approve newsletter","Content","Pending","Christmas"]]);
seed("Home/Calendar",[["Team prayer","Event","Today","09:00"],["Leadership meeting","Event","Today","14:30"],["Newsletter publication","Content","Tomorrow","18:00"]]);
seed("Home/Activity",[["New donation","Finance","Recorded","Today"],["New registration","Connections","Received","Today"],["Course completion","Learning","Completed","Yesterday"]]);
const startTasks:Task[]=[
 {id:"t1",name:"Prepare materials",status:"To do",due:"Dec 20",owner:"MB"},
 {id:"t2",name:"Contact pastors",status:"To do",due:"Dec 22",owner:"LB"},
 {id:"t3",name:"Plan transportation",status:"To do",due:"Jan 15",owner:"MB"},
 {id:"t4",name:"Book accommodation",status:"In progress",due:"Dec 18",owner:"LB"},
 {id:"t5",name:"Fundraising campaign",status:"In progress",due:"Mar 31",owner:"MB"},
 {id:"t6",name:"Confirm team",status:"Done",due:"Dec 12",owner:"MB"},
 {id:"t7",name:"Mission strategy",status:"Done",due:"Dec 10",owner:"LB"},
 {id:"t8",name:"Create budget",status:"Done",due:"Dec 8",owner:"MB"}
];
const projectTabs=["Overview","Tasks","Team","Events","Budget","People","Content","Files"];
const projectData:Record<string,string[][]> = {
 Team:[["Leadership","2 members"],["Evangelism","5 members"],["Logistics","3 members"],["Follow-up","2 members"]],
 Events:[["Team preparation","April 15"],["Departure","April 17"],["School outreach","April 20"]],
 Budget:[["Fundraising","$8,400 / $12,000"],["Travel","$2,400"],["Accommodation","$1,800"]],
 People:[["Registration","42 responses"],["QR codes","128 scans"],["Follow-up","14 open cases"]],
 Content:[["Mission announcement","Scheduled"],["Fundraising newsletter","Draft"],["Prayer update","Published"]],
 Files:[["Mission itinerary.pdf","PDF"],["Ministry strategy","Document"],["Team contact list","Spreadsheet"]]
};
const commands = [
 {label:"Tanzania 2027",kind:"Project",icon:Globe,area:"Connect",page:"Projects",record:"Connect/Projects-0"},
 {label:"Maria Ionescu",kind:"Contact",icon:Waypoints,area:"Connect",page:"People",record:"Connect/People-0"},
 {label:"Create task",kind:"Action",icon:Plus},
 {label:"Create social post",kind:"Action",icon:Send},
 {label:"Record expense",kind:"Action",icon:Plus},
 {label:"Open calendar",kind:"Navigation",icon:CalendarDays,area:"Home",page:"Calendar"},
 {label:"Ask Harvest AI",kind:"Assistant",icon:Sparkles},
 {label:"Ministry vision",kind:"Document",icon:FileText,area:"Manage",page:"Files",record:"Manage/Files-0"},
] as const;
const shared=["People","Projects","Tasks","Events","Content","Finance","Messaging","Forms","Resources","Automations","Reporting"];
const roleMetrics:Record<string,string[][]>={
 Evangelist:[["New believers","128"],["Follow-ups due","14"],["Upcoming outreaches","3"],["Mission funding","72%"]],
 Pastor:[["Community members","248"],["Pastoral follow-ups","8"],["Volunteer teams","6"],["Upcoming services","4"]],
 Finance:[["Monthly income","$14,850"],["Expenses","$4,200"],["Active pledges","32"],["Pending approvals","5"]],
 "Content manager":[["Scheduled posts","24"],["Drafts awaiting review","6"],["Monthly impressions","42.8k"],["Unread messages","18"]]
};
function Muted({children}:{children:ReactNode}){return <p className="text-xs text-muted-foreground">{children}</p>}
function Title({children}:{children:ReactNode}){return <h2 className="text-xl font-semibold tracking-tight">{children}</h2>}
function Pills({items,value,onChange}:{items:readonly string[];value:string;onChange:(v:string)=>void}){
 return <div className="flex flex-wrap gap-1" role="group" aria-label="Select view">{items.map(s=><Button key={s} size="sm" variant={value===s?"secondary":"ghost"} aria-pressed={value===s} onClick={()=>onChange(s)}>{s}</Button>)}</div>
}
function Metrics({items}:{items:string[][]}){
 return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{items.map(([label,value])=><Card key={label} className="py-3"><CardContent className="space-y-1 px-3"><Muted>{label}</Muted><p className="text-xl font-semibold tabular-nums">{value}</p></CardContent></Card>)}</div>
}
function PairRows({items}:{items:string[][]}){return <div className="divide-y rounded-lg border px-3">{items.map(([n,v])=><div key={n} className="flex min-h-11 items-center justify-between gap-2 text-sm"><span>{n}</span><Muted>{v}</Muted></div>)}</div>}
export default function UnifiedDesktopReference(){
 const [area,setArea]=useState<Area>("Connect");
 const [pages,setPages]=useState({...initial,Connect:"Projects"});
 const page=pages[area], key=area+"/"+page;
 const [expanded,setExpanded]=useState<Area[]>(["Connect"]);
 const [collapsed,setCollapsed]=useState(false);
 const [selected,setSelected]=useState<Row|null>(null);
 const [full,setFull]=useState<Row|null>(null);
 const [panel,setPanel]=useState<"record"|"ai"|null>(null);
 const [favorites,setFavorites]=useState<Row[]>([rows["Connect/Projects"][0]]);
 const [queries,setQueries]=useState<Record<string,string>>({});
 const [filters,setFilters]=useState<Record<string,string>>({});
 const [view,setView]=useState("Table");
 const [tasks,setTasks]=useState(startTasks);
 const [projectTab,setProjectTab]=useState("Tasks");
 const [tools,setTools]=useState(projectTabs);
 const [role,setRole]=useState("Evangelist");
 const [palette,setPalette]=useState(false);
 const [commandQuery,setCommandQuery]=useState("");
 const [commandIndex,setCommandIndex]=useState(0);
 const [notice,setNotice]=useState("");
 const [aiQuestion,setAiQuestion]=useState("");
 const [aiResponse,setAiResponse]=useState("");
 const [gallery,setGallery]=useState("Workspace");
 const [tabEnabled,setTabEnabled]=useState(false);
 const [recordTabs,setRecordTabs]=useState<Row[]>([]);
 const [checked,setChecked]=useState<string[]>([]);
 const [dense,setDense]=useState(false);
 const [detailTab,setDetailTab]=useState("Overview");
 const [createOpen,setCreateOpen]=useState(false);
 const [createQuery,setCreateQuery]=useState("");
 const commandInput=useRef<HTMLInputElement>(null);
 const priorFocus=useRef<HTMLElement|null>(null);
 const lastRow=useRef<HTMLElement|null>(null);
 const query=queries[key]??"", filter=filters[key]??"All";
 const filteredCommands=commands.filter(c=>(c.label+" "+c.kind).toLowerCase().includes(commandQuery.toLowerCase()));
 function openPalette(){priorFocus.current=document.activeElement as HTMLElement;setCommandQuery("");setCommandIndex(0);setPalette(true)}
 function closePalette(){setPalette(false);requestAnimationFrame(()=>priorFocus.current?.focus())}
 function closePanel(){setPanel(null);requestAnimationFrame(()=>lastRow.current?.focus())}
 useEffect(()=>{if(palette)commandInput.current?.focus()},[palette]);
 useEffect(()=>{
  const handle=(e:KeyboardEvent)=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();priorFocus.current=document.activeElement as HTMLElement;setCommandQuery("");setCommandIndex(0);setPalette(true)}
   if(e.key==="Escape"){if(palette){setPalette(false);requestAnimationFrame(()=>priorFocus.current?.focus())}else if(createOpen)setCreateOpen(false);else if(panel){setPanel(null);requestAnimationFrame(()=>lastRow.current?.focus())}else if(full)setFull(null)}
  };
  window.addEventListener("keydown",handle);return()=>window.removeEventListener("keydown",handle);
 },[palette,createOpen,panel,full]);
 function navigate(a:Area,p?:string){setArea(a);if(p)setPages(old=>({...old,[a]:p}));setExpanded(old=>old.includes(a)?old:[...old,a]);setPanel(null);setSelected(null);setFull(null);setChecked([]);setView("Table");setGallery("Workspace")}
 function openRecord(r:Row){setSelected(r);setDetailTab("Overview");setPanel("record")}
 function openFull(r:Row){setFull(r);setSelected(r);setPanel(null);setProjectTab("Overview");setTools(projectTabs);if(tabEnabled)setRecordTabs(old=>old.some(t=>t.id===r.id)?old:[...old,r].slice(-6))}
 function pin(r:Row){setFavorites(old=>old.some(t=>t.id===r.id)?old.filter(t=>t.id!==r.id):[...old,r])}
 function execute(c:typeof commands[number]){
  closePalette();
  if("area" in c){navigate(c.area,c.page);if("record" in c){const r=Object.values(rows).flat().find(r=>r.id===c.record);if(r)openRecord(r)}}
  else if(c.kind==="Assistant")setPanel("ai");
  else setNotice(c.label+" — preview only; no record written.")
 }
 const currentRows=(area==="Inbox"?(rows["Inbox/All messages"]??[]).filter(r=>page==="All messages"||r.type===page):rows[key]??[])
 .filter(r=>(filter==="All"||r.status===filter)&&[r.name,r.type,r.status,r.meta].join(" ").toLowerCase().includes(query.toLowerCase()));
 const statusOptions=["All",...new Set((area==="Inbox"?rows["Inbox/All messages"]:rows[key]??[]).map(r=>r.status))];
 const context=full?.name??selected?.name??page;
 const updateTask=(t:Task)=>setTasks(old=>old.map(x=>x.id===t.id?{...x,status:x.status==="Done"?"To do":x.status==="To do"?"In progress":"Done"}:x));
 const taskCard=(t:Task)=><Button key={t.id} variant="outline" className="h-auto min-h-12 w-full justify-start whitespace-normal p-2 text-left" onClick={()=>updateTask(t)}>{t.status==="Done"?<CheckCircle2/>:<Circle/>}<span>{t.name}<span className="block text-xs text-muted-foreground">{t.due} · {t.owner}</span></span></Button>;
 function renderTasks(){return <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><Pills items={["List","Board","Table","Calendar","Timeline"]} value={view} onChange={setView}/><Muted>Tap a task to cycle status · {tasks.filter(t=>t.status==="Done").length}/{tasks.length} done</Muted></div>
 {view==="Board"?<div className="grid grid-cols-3 gap-3">{(["To do","In progress","Done"] as const).map(s=><div key={s} className="min-w-0 space-y-2 rounded-xl bg-muted p-3"><h3 className="font-medium">{s} · {tasks.filter(t=>t.status===s).length}</h3>{tasks.filter(t=>t.status===s).map(taskCard)}<Button variant="ghost" size="sm" onClick={()=>setNotice("Add task — preview only")}><Plus/>Add task</Button></div>)}</div>:view==="Calendar"?<div className="grid grid-cols-3 gap-2">{Array.from(new Set(tasks.map(t=>t.due))).map(d=><div key={d} className="space-y-2 rounded-lg border p-2"><Muted>{d}</Muted>{tasks.filter(t=>t.due===d).map(taskCard)}</div>)}</div>:view==="Timeline"?<div className="space-y-2">{tasks.map((t,i)=><div key={t.id} className="grid grid-cols-[minmax(120px,1fr)_2fr] items-center gap-2 text-xs"><span>{t.name}</span><div className="h-7 rounded bg-muted"><div className="flex h-7 items-center rounded bg-primary px-2 text-primary-foreground" style={{marginLeft:i*5+"%",width:"45%"}}>{t.due}</div></div></div>)}<Muted>Illustrative timeline, not calculated date intervals.</Muted></div>:view==="Table"?<table className="w-full text-left text-sm"><thead><tr className="border-b"><th>Task</th><th>Status</th><th>Due</th><th>Owner</th></tr></thead><tbody>{tasks.map(t=><tr key={t.id} className="border-b"><td><Button variant="ghost" onClick={()=>updateTask(t)}>{t.name}</Button></td><td>{t.status}</td><td>{t.due}</td><td>{t.owner}</td></tr>)}</tbody></table>:<div className="space-y-2">{tasks.map(taskCard)}</div>}</div>}
 function renderProfile(r:Row){return <div className="space-y-4"><div className="flex items-center gap-3"><div className="grid size-12 place-items-center rounded-full bg-muted font-medium">{r.name.split(" ").map(w=>w[0]).slice(0,2).join("")}</div><div><Title>{r.name}</Title><Muted>{r.type}</Muted></div></div><div className="flex gap-2">{[["Email",Mail],["Message",MessageCircle],["Meeting",CalendarDays]] .map(([label,Icon])=>{const Glyph=Icon as typeof Mail;return <Button key={String(label)} variant="outline" size="icon" aria-label={String(label)} onClick={()=>setNotice(String(label)+" — preview only")}><Glyph/></Button>})}</div><Pills items={["Overview","Activity","Details"]} value={detailTab} onChange={setDetailTab}/>{detailTab==="Overview"?<><Muted>Relationship overview</Muted><Metrics items={[["Lifetime giving","€1,250"],["Projects","3"]]}/><h3 className="font-medium">Recent activity</h3><PairRows items={[["Donation received","Today"],["Course completed","Dec 10"],["Replied to newsletter","Dec 8"]]}/></>:detailTab==="Activity"?<PairRows items={[["Joined outreach team","Dec 2"],["Course completed","Dec 10"],["Monthly donation","Today"]]}/>:<PairRows items={[["Relationship",r.type],["Status",r.status],["Reference","Illustrative only"]]}/>}</div>}
 function renderProject(r:Row){return <div className="space-y-4"><Card className="bg-muted"><CardContent className="flex items-center justify-between gap-3"><div className="space-y-2"><Globe className="size-7"/><Title>{r.name}</Title><Muted>{r.type} · April – May 2027</Muted></div><Button variant="ghost" size="icon" aria-label="Toggle favorite" onClick={()=>pin(r)}><Star className={favorites.some(f=>f.id===r.id)?"fill-current":""}/></Button></CardContent></Card><Pills items={tools} value={projectTab} onChange={setProjectTab}/>{projectTab==="Overview"?<><Metrics items={[["Progress",Math.round(tasks.filter(t=>t.status==="Done").length/tasks.length*100)+"%"],["Fundraising","$8,400"],["Team members","12"],["Upcoming events","4"]]}/><h3 className="font-medium">Upcoming milestones</h3><PairRows items={[["Confirm accommodation","January 15"],["Complete fundraising","March 31"]]}/><Button variant="outline" onClick={()=>setTools(tools.length===3?projectTabs:["Overview","Tasks","Team"])}>{tools.length===3?"Show advanced tools":"Use simple project layout"}</Button></>:projectTab==="Tasks"?renderTasks():<PairRows items={projectData[projectTab]??[]}/>}</div>}
 function renderInspector(r:Row){return r.id.startsWith("Connect/People")?renderProfile(r):<div className="space-y-3"><Title>{r.name}</Title><Badge variant="outline">{r.status}</Badge><Muted>{r.type} · {r.meta}</Muted><Pills items={["Overview","Activity","Details"]} value={detailTab} onChange={setDetailTab}/><PairRows items={detailTab==="Activity"?[["Updated","Today"],["Created","Sample date"]]:[["Record type",r.type],["Status",r.status],["Context",r.meta]]}/></div>}
 function renderTable(){return <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[400px] text-left text-sm"><thead className="bg-muted text-xs"><tr><th className="p-2"><input type="checkbox" aria-label="Select all visible rows" checked={currentRows.length>0&&currentRows.every(r=>checked.includes(r.id))} onChange={e=>setChecked(e.target.checked?currentRows.map(r=>r.id):[])}/></th>{["Name","Type","Status","Details"].map(h=><th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead><tbody>{currentRows.map(r=><tr key={r.id} className={selected?.id===r.id?"border-t bg-muted":"border-t"}><td className="p-2"><input type="checkbox" aria-label={"Select "+r.name} checked={checked.includes(r.id)} onChange={e=>setChecked(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id))}/></td><td className={dense?"p-1":"p-2"}><Button variant="ghost" className="h-auto min-h-8 whitespace-normal text-left" onClick={e=>{lastRow.current=e.currentTarget;openRecord(r)}}>{r.name}</Button></td><td className="p-2">{r.type}</td><td className="p-2"><Badge variant="outline">{r.status}</Badge></td><td className="p-2 text-xs text-muted-foreground">{r.meta}</td></tr>)}</tbody></table>{currentRows.length===0&&<p className="p-3 text-sm text-muted-foreground">No matching records.</p>}</div>}
 return <div className="mx-auto max-w-[1600px] space-y-3 text-foreground">
 <div className="flex flex-wrap items-center justify-between gap-2"><Muted>Desktop design lab · fictional data · no production actions</Muted><Pills items={["Workspace","Architecture","Device comparison","Productivity"]} value={gallery} onChange={setGallery}/></div>
 <div className="relative flex h-[min(820px,90dvh)] min-h-[550px] overflow-hidden rounded-xl border bg-background p-2">
 <aside className={(collapsed?"w-14":"w-56")+" flex shrink-0 flex-col gap-3 overflow-y-auto rounded-xl border bg-card p-2"} aria-label="Workspace navigation">
 <div className="flex items-center gap-2"><Sprout className="size-5 shrink-0"/>{!collapsed&&<strong className="flex-1">Harvest</strong>}<Button variant="ghost" size="icon" aria-label="Toggle sidebar" onClick={()=>setCollapsed(v=>!v)}><PanelLeft/></Button></div>
 {!collapsed&&<><div className="rounded-lg border p-2"><strong className="text-sm">My ministry</strong><Muted>Workspace · sample</Muted></div><Button onClick={()=>setCreateOpen(true)}><Plus/>Create</Button></>}
 {nav.map(n=><div key={n.name} className="space-y-1"><div className="flex items-center"><Button variant={n.name===area?"secondary":"ghost"} className="min-w-0 flex-1 justify-start px-2" aria-label={n.name} onClick={()=>navigate(n.name)}><n.icon/>{!collapsed&&n.name}</Button>{!collapsed&&<Button variant="ghost" size="icon-sm" aria-label={"Toggle "+n.name+" sections"} aria-expanded={expanded.includes(n.name)} onClick={()=>setExpanded(old=>old.includes(n.name)?old.filter(a=>a!==n.name):[...old,n.name])}><ChevronRight className={expanded.includes(n.name)?"rotate-90":""}/></Button>}</div>{!collapsed&&expanded.includes(n.name)&&<div className="ml-4 border-l pl-2">{n.pages.map(p=><Button key={p} variant={n.name===area&&p===page?"secondary":"ghost"} size="sm" className="w-full justify-start" onClick={()=>navigate(n.name,p)}><span className={"size-1.5 rounded-full border "+(p===page&&n.name===area?"bg-primary":"")}/>{p}</Button>)}</div>}</div>)}
 {!collapsed&&<><div className="border-t pt-2"><Muted>Favorites</Muted>{favorites.map(r=><Button key={r.id} variant="ghost" size="sm" className="w-full justify-start" onClick={()=>{setGallery("Workspace");openFull(r)}}><Star/><span className="truncate">{r.name}</span></Button>)}</div><Button variant="ghost" className="justify-start" onClick={()=>setNotice("Discover remains reachable via its existing route.")}><Compass/>Discover</Button></>}
 <div className="mt-auto">{!collapsed&&<Button variant="ghost" className="w-full justify-start" onClick={()=>setNotice("Workspace switch / settings — existing profile menu")}>Matei · Profile</Button>}</div>
 </aside>
 <div className="flex min-w-0 flex-1 flex-col">
 <header className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2"><Muted>{area} / {page}{full?" / "+full.name:""}</Muted><div className="flex-1"/><Button variant="outline" size="sm" onClick={openPalette}><Search/>Search <kbd className="text-xs text-muted-foreground">Ctrl K</kbd></Button><Button variant="ghost" size="icon" aria-label="Notifications" onClick={()=>setNotice("Sample notification: newsletter awaiting approval")}><Bell/></Button><Button variant={panel==="ai"?"secondary":"ghost"} size="icon" aria-label="Harvest AI" onClick={()=>setPanel(p=>p==="ai"?null:"ai")}><Sparkles/></Button></header>
 {tabEnabled&&recordTabs.length>0&&<div className="flex gap-1 overflow-x-auto border-b p-1">{recordTabs.map(r=><div key={r.id} className="flex items-center rounded-md border"><Button variant={full?.id===r.id?"secondary":"ghost"} size="sm" onClick={()=>openFull(r)}>{r.name}</Button><Button variant="ghost" size="icon-xs" aria-label={"Close "+r.name+" tab"} onClick={()=>{setRecordTabs(old=>old.filter(t=>t.id!==r.id));if(full?.id===r.id)setFull(null)}}><X/></Button></div>)}</div>}
 <div className="flex min-h-0 flex-1">
 <main className="min-w-0 flex-1 space-y-4 overflow-auto p-4">
 {notice&&<div role="status" className="flex items-center justify-between rounded-lg border p-2 text-sm">{notice}<Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={()=>setNotice("")}><X/></Button></div>}
 {gallery==="Architecture"?<><Title>One responsive architecture</Title><div className="grid grid-cols-2 gap-3">{["Harvest Mobile — touch-first","Harvest Desktop — keyboard-first"].map(n=><Card key={n}><CardContent>{n}</CardContent></Card>)}</div><p className="text-center">↓</p><Card><CardContent className="text-center">One information architecture · Home · Connect · Inbox · Publish · Manage</CardContent></Card><p className="text-center">↓</p><div className="grid grid-cols-3 gap-2">{shared.map(n=><Card key={n} className="py-3"><CardContent className="text-center text-sm">{n}</CardContent></Card>)}</div><p className="text-center">↓</p><Card><CardContent className="text-center">Data · Permissions · AI · Audit · Synchronization</CardContent></Card></>:gallery==="Device comparison"?<><Title>Same product, different presentation</Title><PairRows items={[["Navigation","Bottom tabs → floating sidebar"],["Details","Full-screen → inspector/full-screen"],["Tasks","Touch views → table/board/timeline"],["Search","Search screen → command palette"],["AI","Sheet → right panel"],["Dashboard","Stacked → configurable columns"],["Editing","Focused → contextual panels"],["Selection","Long press → bulk/keyboard"],["Favorites","Home shortcuts → sidebar"],["Multitasking","Focused screen → optional tabs"]]}/></>:gallery==="Productivity"?<><Title>Desktop productivity</Title><Button variant="outline" onClick={()=>setTabEnabled(v=>!v)}>{tabEnabled?"Disable":"Enable"} optional record tabs</Button><Button variant="outline" onClick={()=>setDense(v=>!v)}>{dense?"Standard":"Compact"} table density</Button><PairRows items={[["Saved views","Shared filters"],["Advanced project tools","Dependencies, subtasks, custom fields"],["Timeline and workload","Optional later phase"],["Bulk edit","Permission-checked per record"],["Keyboard","Ctrl/Cmd+K; Esc; accessible row navigation"],["Cross-device","Same records, no duplicate workflows"]]}/></>:full?<><Button variant="ghost" onClick={()=>setFull(null)}>← Back to list</Button>{full.id.startsWith("Connect/Projects")?renderProject(full):renderInspector(full)}</>:key==="Home/My tasks"?<><Title>My tasks</Title>{renderTasks()}</>:key==="Publish/Analytics"?<><Title>Content performance</Title><Metrics items={[["Impressions","24.8k"],["Engagements","1,842"],["Newsletter opens","42%"],["Website visits","1,240"]]}/></>:<><div className="flex items-center justify-between"><Title>{page}</Title><Button size="sm" onClick={()=>setCreateOpen(true)}><Plus/>Create</Button></div>{key==="Home/Today"&&<><h3 className="font-medium">Needs attention</h3><PairRows items={[["3 people need follow-up","Christmas outreach"],["2 unanswered messages","Partners"],["Newsletter awaiting approval","Publishing"]]}/><Pills items={Object.keys(roleMetrics)} value={role} onChange={setRole}/><Metrics items={roleMetrics[role]}/></>}{key==="Connect/Projects"&&<Metrics items={[["Active projects","4"],["Tasks completed","32/48"]]}/ >}{key==="Manage/Finance"&&<Metrics items={[["Income","$8,450"],["Expenses","$2,180"]]}/ >}<div className="flex flex-wrap items-center gap-2"><Input type="search" className="max-w-60" aria-label={"Search "+page} placeholder={"Search "+page.toLowerCase()} value={query} onChange={e=>setQueries(old=>({...old,[key]:e.target.value}))}/><Pills items={statusOptions} value={filter} onChange={s=>setFilters(old=>({...old,[key]:s}))}/><div className="flex-1"/>{[[List,"List"],[Table2,"Table"],[Columns3,"Board"]].map(([Icon,label])=>{const Glyph=Icon as typeof List;return <Button key={String(label)} variant={view===label?"secondary":"ghost"} size="icon-sm" aria-label={String(label)} onClick={()=>setView(String(label))}><Glyph/></Button>})}<Button variant="outline" size="sm" onClick={()=>setNotice("Saved view preview: "+page+" / "+filter)}>Save view</Button></div>{checked.length>0&&<div className="flex items-center gap-2"><Muted>{checked.length} selected</Muted><Button variant="outline" size="sm" onClick={()=>setNotice("Bulk action preview; no records changed.")}>Bulk actions</Button><Button variant="ghost" size="sm" onClick={()=>setChecked([])}>Clear</Button></div>}{view==="Board"?<div className="grid grid-cols-3 gap-2">{statusOptions.filter(s=>s!=="All").map(s=><div key={s} className="space-y-2 rounded-lg bg-muted p-2"><h3 className="text-sm font-medium">{s}</h3>{currentRows.filter(r=>r.status===s).map(r=><Button key={r.id} variant="outline" className="h-auto w-full whitespace-normal text-left" onClick={e=>{lastRow.current=e.currentTarget;openRecord(r)}}>{r.name}</Button>)}</div>)}</div>:view==="List"?<div className="divide-y">{currentRows.map(r=><Button key={r.id} variant="ghost" className="h-auto min-h-11 w-full justify-between" onClick={e=>{lastRow.current=e.currentTarget;openRecord(r)}}><span>{r.name}</span><span className="text-xs text-muted-foreground">{r.meta}</span></Button>)}</div>:renderTable()}</>}
 </main>
 {panel&&<aside className="w-[min(38%,400px)] min-w-[240px] shrink-0 space-y-4 overflow-auto border-l bg-card p-4" aria-label={panel==="ai"?"Harvest AI":"Record inspector"}><div className="flex items-center gap-2">{panel==="ai"?<Sparkles className="size-4"/>:<PanelRight className="size-4"/>}<strong className="flex-1 text-sm">{panel==="ai"?"Harvest AI":"Quick record preview"}</strong><Button variant="ghost" size="icon-sm" aria-label="Close panel" onClick={closePanel}><X/></Button></div>{panel==="record"&&selected?<>{renderInspector(selected)}<Button className="w-full" onClick={()=>openFull(selected)}>Open full record <ArrowUpRight/></Button><Button variant="outline" className="w-full" onClick={()=>pin(selected)}>{favorites.some(r=>r.id===selected.id)?"Unpin":"Pin to favorites"}</Button></>:panel==="ai"?<><Badge variant="outline">Context: {context}</Badge><Card className="py-3"><CardContent className="text-sm">What needs my attention in this project?</CardContent></Card><p className="text-sm">Three illustrative overdue tasks. Accommodation and transportation are important dependencies.</p><Muted>Suggested actions</Muted>{["Prepare follow-up tasks","Draft a team update"].map(a=><Button key={a} variant="outline" className="w-full whitespace-normal" onClick={()=>setNotice(a+" — preview only; confirmation required")}>{a}</Button>)}<Input aria-label="Ask Harvest AI" placeholder="Ask about this context..." value={aiQuestion} onChange={e=>setAiQuestion(e.target.value)}/><Button disabled={!aiQuestion.trim()} onClick={()=>{setAiResponse("Illustrative response for "+context+": "+aiQuestion);setAiQuestion("")}}>Ask</Button>{aiResponse&&<p role="status" className="text-sm">{aiResponse}</p>}<Button variant="ghost" onClick={()=>setNotice("Full assistant chat remains accessible; preview only.")}>Open full chat</Button><Muted>No AI provider connected.</Muted></>:null}</aside>}
 </div></div>
 {palette&&<div className="absolute inset-0 z-10 flex items-start justify-center bg-background/80 pt-16"><section role="dialog" aria-modal="true" aria-label="Command palette" className="w-full max-w-xl space-y-3 rounded-xl border bg-card p-4 shadow-lg"><div className="flex items-center gap-2"><Search/><Input ref={commandInput} aria-label="Search commands" placeholder="Search or type a command..." value={commandQuery} onChange={e=>{setCommandQuery(e.target.value);setCommandIndex(0)}} onKeyDown={e=>{if(e.key==="ArrowDown"){e.preventDefault();setCommandIndex(i=>Math.min(i+1,filteredCommands.length-1))}if(e.key==="ArrowUp"){e.preventDefault();setCommandIndex(i=>Math.max(0,i-1))}if(e.key==="Enter"&&filteredCommands[commandIndex])execute(filteredCommands[commandIndex])}}/><Button variant="ghost" onClick={closePalette}>Esc</Button></div><Muted>{commandQuery?"Search results":"Quick access"}</Muted>{filteredCommands.map((c,i)=><Button key={c.label} variant={commandIndex===i?"secondary":"ghost"} className="w-full justify-start" onClick={()=>execute(c)}><c.icon/>{c.label}<span className="ml-auto text-xs text-muted-foreground">{c.kind}</span></Button>)}{filteredCommands.length===0&&<Muted>No matching commands</Muted>}</section></div>}
 {createOpen&&<div className="absolute inset-0 z-10 flex items-start justify-center bg-background/80 pt-16"><section role="dialog" aria-modal="true" aria-label="Create" className="w-full max-w-lg space-y-3 rounded-xl border bg-card p-4 shadow-lg"><div className="flex items-center justify-between"><Title>Create</Title><Button variant="ghost" size="icon" aria-label="Close create" onClick={()=>setCreateOpen(false)}><X/></Button></div><Muted>Context: {context}</Muted><Input aria-label="Search creation actions" placeholder="Search actions" value={createQuery} onChange={e=>setCreateQuery(e.target.value)}/><div className="grid grid-cols-2 gap-2">{["Task","Project","Contact","Event","Expense","Content","File","Form","Automation","Course"].filter(s=>s.toLowerCase().includes(createQuery.toLowerCase())).map(s=><Button key={s} variant="outline" onClick={()=>{setNotice("Create "+s+" in "+context+" — preview only");setCreateOpen(false)}}><Plus/>{s}</Button>)}</div></section></div>}
 </div></div>
}
