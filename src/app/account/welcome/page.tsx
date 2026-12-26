import { getResume } from "@/server/onboarding-resume";
import { FinishSetupCard } from "@/components/home/finish-setup-card";
import { FirstStepsCard } from "@/components/home/first-steps-card";
import { eventsEnabled } from "@/server/events-mode";
import { hasPersonalFirstSteps, personalFirstSteps, startPersonalNextSteps, type PersonalStepId } from "@/server/personal-first-steps";
import Link from "next/link";
import { clockLocale } from "@/server/clock-locale";
import { Bookmark } from "lucide-react";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { getAccountProfile } from "@/server/account-profile";
import { communitiesEnabled } from "@/server/communities-mode";
import { joinedCommunities } from "@/server/community-joining";
import { servingShifts } from "@/server/serving-shifts";
import { homeChurch } from "@/server/home-church";
import { personalNoticeSummary } from "@/server/personal-notices";
import { nextPersonalEvent, personalEventList } from "@/server/personal-events";
import { listPersonalPins } from "@/server/personal-pins";
import { serverNow } from "@/server/event-page";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { landingFor } from "@/server/landing";
import { listMyLearning } from "@/server/free-catalog";
import { pageSession } from "@/server/page-session";
import { safeSourcePath } from "@/server/connect-invitations";
import { personalHomeRows, personalItemHref } from "@/lib/personal-home";
import { unreadCount } from "@/server/community-notifications";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { searchDiscover } from "@/server/discover/public";
import { publicHref } from "@/lib/discover-ui";
import { myMinistryQuestions } from "@/server/follow-up-offers";
import { PersonalHomeBody, type PersonalGroup } from "@/components/home/personal-home-body";
import { resolveFreePhoneNavigation } from "@/lib/navigation";
import { resolveCompactPhone } from "@/lib/compact-phone-navigation";
import { defaultPersonalFavorites, personalApps, shownFavorites, type PersonalAppId } from "@/lib/phone-apps";
import { getPersonalHome } from "@/server/personal-home";
import { HomeLine, HomeTile } from "@/components/home/home-group";
import { avatarTone } from "@/lib/avatar-tone";
import { HomeLearningCard } from "@/components/home/home-learning-card";
import { PublicFrame } from "@/components/connect/public-frame";
import { PersonalAccount } from "@/components/account/personal-account";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { PersonalSignOut } from "@/components/connect/personal-sign-out";
import { BlockHeading } from "@/components/home/block-heading";
import { CommunityRows } from "@/components/home/community-rows";
import { HomeDashboard, type HomeBlock } from "@/components/home/home-dashboard";
import { DesktopHomeHeader } from "@/components/home/desktop-home-header";
import { HomeEmptyCard } from "@/components/home/home-focus";
import { VerseOfTheDayCard } from "@/components/home/verse-of-the-day-card";
import { verseOfTheDay } from "@/server/verse-of-the-day";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { ContinueLearningCard } from "@/components/home/continue-learning-card";
import { HomeGreeting } from "@/components/home/home-greeting";
import { PersonalNotifications } from "@/components/home/personal-notifications";
import { EventCard } from "@/components/events/event-card";
import { PersonalQuickActions } from "@/components/home/personal-quick-actions";
import { Button } from "@/components/ui/button";
import { freeCreateOptions } from "@/server/free-create";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { pageTitle } from "@/lib/page-title";
export const dynamic="force-dynamic";
export async function generateMetadata() { return {robots:{index:false,follow:false},referrer:"no-referrer", title: await pageTitle("welcome") }; }

/**
 * The personal account's Home. Desktop keeps the welcome page with its buttons. Phones (the free app's Home tab, Harvest Mobile M10, FA-8) show the
 * personal Home in the prototype's order: the greeting with the bell (founder's layout reference, 18 Dec 2026), your communities, continue learning, notifications, your space (the four quick
 * actions as pills) and the next event. Every block reads through a list that already exists (joined communities, each community's own notification
 * list, My learning, each ministry's member event list). The prototype's daily Scripture card waits for the Bible feature. The welcome buttons live in
 * the account menu on phones.
 */
export default async function Welcome({searchParams}:{searchParams:Promise<{from?:string}>}){
 const session=await pageSession("personal"),source=safeSourcePath((await searchParams).from),db=getDb(),profile=await getAccountProfile(db,session.user.id);
 const setupHref=`/account/onboarding${source==="/resources/start"?"":`?from=${encodeURIComponent(source)}`}`;
 if(profile.onboarding==="pending")redirect(setupHref);
 const t=await getTranslations("Invitations"),setup=await getTranslations("AccountProfile"),start=await getTranslations("FreeApp");
 // A person who owns no ministry can start one here (one owned ministry per account, 17 Dec 2026); the free account menu offers it too on phones.
 const {owns}=await landingFor(db,session.user.id,undefined);
 // Home offers serving only where the Serving page itself is open.
 const serving=communitiesEnabled()&&freeCatalogEnabled()?await nextServing(session.user.id):null;
 // Phone (Harvest Mobile free app, default since 4 Dec 2026): the free app's top bar and dock on its Home tab, as on Discover and Coming soon.
 // FA-3: the + on Home offers what this person can create today (a post in a joined community that lets them post).
 const phone:FreePhoneProps|null=communitiesEnabled()?{unified:unifiedNavEnabled(),apps:personalAppGates(),tab:"home",page:"dashboard",signedIn:true,name:session.user.name,returnTo:"/account/welcome",create:await freeCreateOptions(db,session.user.id)}:null;
 const frame=phone?{header:<><p className="hidden items-center gap-2 text-base font-semibold lg:flex"><HarvestLogo className="size-6 text-foreground" />{t("personalBrand")}</p><FreePhoneHeader {...phone}/></>,
  headerClassName:freePhoneHeaderClass(phone.unified),mainClassName:`pt-4 pb-10 lg:py-16 ${phoneDockPadding}`,after:<FreePhoneDock {...phone}/>}:{};
 const welcome=<div className="space-y-6"><h1 className="text-3xl font-semibold">{t("welcomeTitle")}</h1><p className="max-w-prose">{t("welcomeBody")}</p>
 <div className="flex flex-wrap gap-3"><Button asChild className="min-h-11"><Link href="/resources/start" prefetch={false}>{t("resources")}</Link></Button><Button asChild variant="outline" className="min-h-11"><Link href="/account/profile">{t("profile")}</Link></Button>{communitiesEnabled()&&<><Button asChild variant="outline" className="min-h-11"><Link href="/discover" prefetch={false}>{t("discover")}</Link></Button><Button asChild variant="outline" className="min-h-11"><Link href="/account/communities" prefetch={false}>{t("myCommunities")}</Link></Button></>}{personalAppGates().churches&&<Button asChild variant="outline" className="min-h-11"><Link href="/account/churches" prefetch={false}>{(await getTranslations("PersonalHome.body"))("findChurch")}</Link></Button>}{serving&&<Button asChild variant="outline" className="min-h-11"><Link href="/account/serving" prefetch={false} data-welcome-serving="">{(await getTranslations("PersonalHome.body"))("yourServingNext",{line:serving.line})}</Link></Button>}{profile.onboarding==="skipped"&&<Button asChild variant="outline" className="min-h-11"><Link href={setupHref}>{setup("finishSetup")}</Link></Button>}{source!=="/resources/start"&&<Button asChild variant="outline" className="min-h-11"><Link href={source} prefetch={false}>{t("return")}</Link></Button>}{!owns&&<Button asChild variant="ghost" className="min-h-11"><Link href="/workspaces/new" prefetch={false}>{start("startMinistry")}</Link></Button>}<Button asChild variant="outline" className="min-h-11"><Link href="/connect/rights" prefetch={false}>{t("responseRights")}</Link></Button></div><PersonalSignOut/></div>;
 if(!phone)return <PersonalAccount><PublicFrame personal notice={false} {...frame}>{welcome}</PublicFrame></PersonalAccount>;
 const extras=<div className="flex flex-col gap-2">{profile.onboarding==="skipped"&&<Button asChild variant="outline" className="min-h-11 w-full lg:w-fit"><Link href={setupHref}>{setup("finishSetup")}</Link></Button>}{source!=="/resources/start"&&<Button asChild variant="outline" className="min-h-11 w-full lg:w-fit"><Link href={source} prefetch={false}>{t("return")}</Link></Button>}</div>;
 const hasExtras=profile.onboarding==="skipped"||source!=="/resources/start";
 const unfinished=!owns&&await getResume(db,session.user.id)!==null;
 // The unified app: one Home for both widths, inside the member shell on desktop (founder, 22 Dec 2026: the desktop follows the phone).
 if(phone.unified){
  // What applies to this person only, as one row at the top on desktop (the phone keeps them in its account menu and at the end of Home).
  const applies=hasExtras||!owns?<>{profile.onboarding==="skipped"&&<Button asChild variant="outline" className="min-h-11"><Link href={setupHref}>{setup("finishSetup")}</Link></Button>}{source!=="/resources/start"&&<Button asChild variant="outline" className="min-h-11"><Link href={source} prefetch={false}>{t("return")}</Link></Button>}{!owns&&<Button asChild variant="ghost" className="min-h-11"><Link href="/workspaces/new" prefetch={false}>{start("startMinistry")}</Link></Button>}</>:null;
  return <DiscoverFrame signedIn tab="home" serves={Promise.resolve(serving!==null)} brand={t("personalBrand")} phoneHeader={<FreePhoneHeader {...phone}/>} headerClassName={freePhoneHeaderClass(phone.unified)}
   mainClassName={`pt-4 pb-10 lg:py-8 ${phoneDockPadding}`} after={<FreePhoneDock {...phone}/>}>
   {unfinished&&<div className="lg:hidden"><FinishSetupCard/></div>}
   {await personalHome({userId:session.user.id,name:profile.name,title:(await getTranslations("ComponentsAppShell"))("phoneHome"),extras,hasExtras,phone,serving,desktop:{applies,setup:unfinished?<FinishSetupCard/>:null}})}
  </DiscoverFrame>;
 }
 return <PersonalAccount><PublicFrame personal notice={false} {...frame}><div className="max-lg:hidden">{welcome}</div>{unfinished&&<FinishSetupCard/>}<div className="lg:hidden">{await personalHome({userId:session.user.id,name:profile.name,title:t("welcomeTitle"),extras,hasExtras,phone,serving})}</div></PublicFrame></PersonalAccount>;
}

/** The home church row: its name and logo, or null ("Find a church"), also when the read fails. It opens the church's own page, else the churches screen. */
async function myChurch(db:ReturnType<typeof getDb>,userId:string){
 const church=await homeChurch(db,userId).catch(()=>null);
 return church&&{name:church.name,href:`/account/churches/${church.id}`,logoUrl:church.logo};
}

/**
 * The person's next shift in one line, for Home's way to /account/serving; null when they have none, so nobody else sees serving on Home. A failed
 * read leaves the row out. Pending invitations join this once their read exists (Builder 12, `servingMine`).
 */
async function nextServing(userId:string){
 const shift=(await servingShifts(userId)).find((item)=>item.status!=="recent"&&!item.cancelledAt);
 if(!shift)return null;
 const t=await getTranslations("PersonalHome.body"),format=await getFormatter(),timeZone=shift.timeZone;
 if(shift.status==="ongoing")return{line:t("servingNow",{team:shift.roleName})};
 return{line:t("servingLine",{team:shift.roleName,day:format.dateTime(shift.startsAt,{weekday:"short",day:"numeric",month:"short",timeZone}),time:format.dateTime(shift.startsAt,{hour:"numeric",minute:"2-digit",timeZone})})};
}

/** The phone Home's blocks. A section always shows, empty or not (founder rule, 4 Dec 2026); a module that is switched off leaves its block out. */
async function personalHome({userId,name,title,extras,hasExtras,phone,serving,desktop}:{/** Set for the unified Home, which is drawn at both widths: what desktop adds above it. */ desktop?:{applies:React.ReactNode;/** The unfinished ministry questions, under the greeting. */setup:React.ReactNode};userId:string;name:string;title:string;extras:React.ReactNode;hasExtras:boolean;phone:FreePhoneProps;serving:{line:string}|null}){
 const db=getDb(),t=await getTranslations("PersonalHome"),now=serverNow();
 const catalog=freeCatalogEnabled();
 const [joined,courses]=await Promise.all([joinedCommunities(db,userId),catalog?listMyLearning(db,userId):null]);
 // Each joined community's own notification list (the community bell's read), newest first across them, with their unread counts for the bell.
 const [notices,next]=await Promise.all([personalNoticeSummary(db,userId,personalHomeRows,joined),nextPersonalEvent(db,userId,now)]);
 const first=name.trim().split(/\s+/)[0]??"";
 const blocks:HomeBlock[]=[];
 blocks.push({id:"greeting",on:"phone",node:<HomeGreeting title={first?t("greeting",{name:first}):t("greetingNoName")} description={t("greetingLine")}
  bell={{href:"/account/notifications",label:notices.unread?t("bellUnread",{count:notices.unread}):t("bell"),unread:notices.unread}}/>});
 blocks.push({id:"communities",on:"phone",labelledBy:"home-communities",node:<>
  <BlockHeading id="home-communities" title={t("yourCommunities")} href="/account/communities" seeAll={t("seeAll")}/>
  {joined.length?<CommunityRows join={{href:"/discover?type=community",label:t("join")}} communities={joined.map((community)=>({id:community.slug,name:community.name,href:`/communities/${community.slug}/forum`,unread:notices.unreadBySlug[community.slug]}))}/>:<HomeEmptyCard id="communities" text={t("noCommunities")}/>}
 </>});
 if(courses){
  const path=courses.find((course)=>course.lessons>0&&course.completed<course.lessons);
  blocks.push({id:"learning",on:"phone",labelledBy:"home-learning",node:<>
   <BlockHeading id="home-learning" title={t("continueLearning")} href="/account/learning" seeAll={t("seeAll")}/>
   {path?<ContinueLearningCard course={path}/>:<HomeEmptyCard id="learning" text={courses.length?t("allDone"):t("noCourses")}/>}
  </>});
 }
 const verse=bibleScreensEnabled()?await verseOfTheDay(getDb(),now):null;
 if(verse)blocks.push({id:"verse",on:"phone",labelledBy:"home-verse",node:<>
  <BlockHeading id="home-verse" title={t("forYourDay")} seeAll={t("seeAll")}/>
  <VerseOfTheDayCard verse={verse}/>
 </>});
 blocks.push({id:"notifications",on:"phone",labelledBy:"home-notifications",node:<>
  <BlockHeading id="home-notifications" title={t("notifications")} href="/account/notifications" seeAll={t("seeAll")}/>
  {notices.items.length?<PersonalNotifications items={notices.items}/>:<HomeEmptyCard id="notifications" text={t("noNotifications")}/>}
 </>});
 blocks.push({id:"quick",on:"phone",labelledBy:"home-quick",node:<><BlockHeading id="home-quick" title={t("yourSpace")} seeAll={t("seeAll")}/><PersonalQuickActions labelledBy="home-quick" tools={freeCatalogEnabled()}/></>});
 if(next!==undefined)blocks.push({id:"events",on:"phone",labelledBy:"home-events",node:<>
  <BlockHeading id="home-events" title={t("comingUp")} seeAll={t("seeAll")}/>
  {next?<div data-home-event=""><EventCard event={next.event} clocks={await clockLocale(userId)} now={now} href={`/communities/${encodeURIComponent(next.slug)}/events/${next.event.id}`} className="rounded-2xl shadow-soft" tile="calendar"/></div>
   :<HomeEmptyCard id="events" text={t("noEvents")}/>}
 </>});
 if(hasExtras)blocks.push({id:"extras",on:"phone",node:extras});
 // The unified phone Home (UI rework R2, the founder's navigation reference): the verse, then collapsible Favorites, Continue learning, My communities,
 // Upcoming events and Recently saved. It stands in for the earlier phone sections; the greeting and the extras stay.
 if(unifiedNavEnabled()){
  const b=await getTranslations("PersonalHome.body"),kinds=await getTranslations("PersonalHome.body.savedKind");
  const path=courses?.find((course)=>course.lessons>0&&course.completed<course.lessons);
  const unread=await Promise.all(joined.slice(0,5).map((community)=>unreadCount(db,userId,community.slug).catch(()=>0)));
  // Recently saved: the person's pins (newest first), then their Discover saves, two rows as in the reference.
  // Pins open Notes, Prayer and Calendar, so none are listed where those are closed.
  const pins=catalog?await listPersonalPins(db,userId).catch(()=>[]):[];
  const discovered=discoverGateOpen()?await searchDiscover(db,new URLSearchParams({saved:"1"}),discoverRouteDeps(),userId).then((page)=>page.items).catch(()=>[]):[];
  const pinHref={note:"/account/notes",prayer:"/account/prayer",reminder:"/account/calendar"} as const;
  const saved=[...pins.map((pin)=>({key:`pin-${pin.id}`,href:pin.itemType==="note"?pinHref.note:personalItemHref(pin.itemType as "prayer"|"reminder",pin.itemId,pin.dueOn),title:pin.title||b("untitled"),subtitle:b(`savedPin.${pin.itemType as keyof typeof pinHref}`)})),
    ...discovered.map((item)=>({key:`${item.type}-${item.id}`,href:publicHref(item),title:item.name,subtitle:kinds(item.type)}))].slice(0,3);
  const events=next===undefined?undefined:(await personalEventList(db,userId,"upcoming",now).catch(()=>[])??[]).filter(({event})=>event.status==="published").slice(0,3),format=await getFormatter();
  const initials=(name:string)=>name.split(/\s+/).filter(Boolean).map((part)=>part[0]).join("").slice(0,2).toLocaleUpperCase();
  // Desktop cards hold up to three rows and then lead to the whole list; the phone Home keeps its own counts.
  const seeAll=(href:string)=><Link href={href} prefetch={false} data-home-see-all="" className="text-muted-foreground hover:text-foreground hidden min-h-11 items-center justify-end text-xs outline-none focus-visible:underline lg:flex">{t("seeAll")}</Link>;
  const groups:PersonalGroup[]=[];
  if(courses)groups.push({id:"continueLearning",title:b("continueLearning"),node:path?<>{courses.filter((course)=>course.lessons>0&&course.completed<course.lessons).slice(0,3).map((course,index)=><div key={course.slug} className={index?"max-lg:hidden":undefined}><HomeLearningCard course={course}/></div>)}{seeAll("/account/learning")}</>:<HomeEmptyCard id="learning" text={courses.length?t("allDone"):t("noCourses")} link={{href:"/discover?type=course",label:t("discoverCourses")}}/>});
  groups.push({id:"myCommunities",title:b("myCommunities"),node:joined.length?<><ul>{joined.slice(0,5).map((community,index)=><li key={community.slug} className={index>2?"lg:hidden":undefined}><HomeLine href={`/communities/${community.slug}/forum`} title={community.name}
   left={<span aria-hidden="true" className="text-[var(--hv-avatar-fg)] flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold" style={{background:`var(--hv-avatar-${avatarTone(community.slug)})`}}>{initials(community.name)}</span>}
   // A count of 1 to 4 stays hidden.
   subtitle={community.memberCount>=5?b("members",{count:community.memberCount}):undefined}
   end={unread[index]?<span className="bg-primary/15 text-primary rounded-[7px] px-2 py-1 text-xs font-medium">{b("newCount",{count:unread[index]})}</span>:undefined}/></li>)}</ul>{seeAll("/account/communities")}</>:<HomeEmptyCard id="communities" text={t("noCommunities")} link={{href:"/discover?type=community",label:t("findCommunity")}}/>});
  if(events!==undefined)groups.push({id:"upcomingEvents",title:b("upcomingEvents"),node:events.length?<><ul>{events.map(({slug,event},index)=><li key={event.id} data-home-event="" className={index>1?"max-lg:hidden":undefined}><HomeLine href={`/communities/${encodeURIComponent(slug)}/events/${event.id}`} title={event.title}
   left={<HomeTile app="events"/>} subtitle={b("eventLine",{day:format.dateTime(new Date(event.startsAt),{weekday:"short",day:"numeric",month:"short",timeZone:event.timeZone}),time:format.dateTime(new Date(event.startsAt),{hour:"numeric",minute:"2-digit",timeZone:event.timeZone})})}/></li>)}</ul>{seeAll("/account/events")}</>:<HomeEmptyCard id="events" text={t("noEvents")} link={{href:"/account/events",label:t("discoverEvents")}}/>});
  groups.push({id:"recentlySaved",title:b("recentlySaved"),node:saved.length?<><ul>{saved.map((row,index)=><li key={row.key} className={index>1?"max-lg:hidden":undefined}><HomeLine href={row.href} title={row.title} subtitle={row.subtitle} left={<Bookmark aria-hidden="true" className="text-muted-foreground size-5 shrink-0"/>}/></li>)}</ul>{seeAll("/account/saved")}</>:<HomeEmptyCard id="saved" text={b("noSaved")} link={bibleScreensEnabled()?{href:"/bible",label:t("openBible")}:undefined}/>});
  // The same apps, ids, labels and routes as the phone grid: the compact navigation model for the free app plus its two screens outside it (R1's phone-apps).
  const shell=await getTranslations("ComponentsAppShell"),prefs=await getPersonalHome(db,userId).catch(()=>({favorites:null,collapsedGroups:[],welcomeClosed:true}));
  const {nav,search}=resolveFreePhoneNavigation({tab:phone.tab,page:phone.page,signedIn:phone.signedIn,discover:phone.discover,create:phone.create,unified:phone.unified});
  const model=resolveCompactPhone({mode:"personal",nav,search});
  const dock=personalApps(model,"/account/welcome",phone.apps),apps=[...dock.fixed,...dock.apps].filter((app)=>app.pinnable&&app.href).map((app)=>({id:app.id,label:shell(`phoneApps.${app.label}`),href:app.href!}));
  const favorites=shownFavorites(prefs.favorites??defaultPersonalFavorites).filter((id):id is PersonalAppId=>apps.some((app)=>app.id===id));
  // The one-time welcome card (U03): until the person closes it. Profiles that existed before it count as closed (0319).
  // A person with First steps has that as their first day instead, also after hiding or finishing it (24 Dec 2026).
  const welcome=prefs.welcomeClosed||await hasPersonalFirstSteps(db,userId).catch(()=>true)?undefined:{church:Boolean(phone.apps?.churches),bible:bibleScreensEnabled(),discover:communitiesEnabled()};
  // The first days of a new account (the founder's drawing, "First day, personal"): the next step and First steps, above the rest of Home.
  const starting=await personalFirstSteps(db,userId);
  let startCard:React.ReactNode=null,churchInSteps=false;
  if(starting){
    const words=await getTranslations("FirstSteps.personal");
    type Offered={id:PersonalStepId;title:string;hint:string;href:string;done:boolean};
    const offer=(id:PersonalStepId,href:string,hint=words(`${id}.hint`)):Offered=>({id,title:words(`${id}.title`),hint,href,done:starting.done[id]});
    const first=[
      ...(bibleScreensEnabled()?[offer("plan","/bible/plans")]:[]),
      ...(phone.apps?.churches?[offer("church","/account/churches",starting.city?words("church.near",{city:starting.city}):undefined)]:[]),
      offer("community","/discover?type=community"),
    ];
    // "Next steps": the same card, once, after the first list is done; the list is fixed as it starts.
    let steps=first,list:"first"|"next"="first";
    if(starting.next||first.every((step)=>step.done)){
      const next=[
        ...(bibleScreensEnabled()?[offer("verse","/bible")]:[]),
        ...(phone.apps?.tools?[offer("note","/account/notes")]:[]),
        ...(eventsEnabled()?[offer("event","/account/events")]:[]),
      ];
      steps=starting.next?next.filter((step)=>starting.next!.includes(step.id)):next.filter((step)=>!step.done);
      list="next";
      if(!starting.next&&steps.length>=2)await startPersonalNextSteps(db,userId,steps.map((step)=>step.id));
      else if(!starting.next)steps=[];
    }
    churchInSteps=steps.some((step)=>step.id==="church"&&!step.done);
    const all=await getTranslations("FirstSteps");
    if(steps.some((step)=>!step.done))startCard=<div className="mb-4"><FirstStepsCard seed={userId} variant="dusk" saveUrl="/api/account/first-steps" title={list==="next"?all("nextTitle"):undefined} doneTitle={list==="next"?all("title"):words("profile")} steps={steps}/></div>;
  }
  // While First steps asks them to find their church, the separate "Find a church" row would say it twice.
  const church=phone.apps?.churches?await myChurch(db,userId):undefined;
  const body=<PersonalHomeBody owner={userId} verse={verse} groups={groups} favorites={favorites} collapsed={prefs.collapsedGroups} apps={apps} church={churchInSteps&&church===null?undefined:church} serving={serving} questions={communitiesEnabled()?(await myMinistryQuestions(db,userId)).length:0} welcome={welcome}/>;
  if(!desktop)return <div data-personal-home="" data-unified-phone=""><HomeDashboard title={title} blocks={[{id:"home-body",on:"phone",node:<>{startCard}{body}</>},...blocks.filter((block)=>block.id==="extras")]}/></div>;
  // The greeting comes first in the page, so keyboard and screen reader order match what is seen.
  const hello=await getTranslations("PersonalHome");
  return <div data-personal-home="" data-unified-phone="" className="mx-auto flex w-full max-w-[1200px] flex-col gap-4">
   <h1 className="sr-only">{title}</h1>
   <DesktopHomeHeader title={first?hello("greeting",{name:first}):hello("greetingNoName")} description={hello("greetingLine")}
    bellLabel={notices.unread?hello("bellUnread",{count:notices.unread}):hello("bell")} unread={notices.unread}/>
   {desktop.setup&&<div className="hidden lg:block">{desktop.setup}</div>}
   <section data-home-block="home-body" className="min-w-0">{startCard}{body}</section>
   {hasExtras&&<section data-home-block="extras" className="lg:hidden">{extras}</section>}
   {desktop.applies&&<div data-home-applies="" className="hidden flex-wrap gap-2 lg:flex">{desktop.applies}</div>}
  </div>;
 }
 return <div data-personal-home="" data-unified-phone={unifiedNavEnabled()?"":undefined}><HomeDashboard title={title} blocks={blocks}/></div>;
}
