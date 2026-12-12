import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { getAccountProfile } from "@/server/account-profile";
import { communitiesEnabled } from "@/server/communities-mode";
import { joinedCommunities } from "@/server/community-joining";
import { listNotifications } from "@/server/community-notifications";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning, listMyPurchases } from "@/server/free-catalog";
import { pageSession } from "@/server/page-session";
import { safeSourcePath } from "@/server/connect-invitations";
import { latestNotices, personalHomeRows, personalNoticeCommunities } from "@/lib/personal-home";
import { PublicFrame } from "@/components/connect/public-frame";
import { PersonalSignOut } from "@/components/connect/personal-sign-out";
import { LearningPathCard } from "@/components/catalog/learning/learning-path-card";
import { BlockHeading } from "@/components/home/block-heading";
import { CommunityShortcuts } from "@/components/home/community-shortcuts";
import { HomeDashboard, type HomeBlock } from "@/components/home/home-dashboard";
import { HomeEmptyCard } from "@/components/home/home-focus";
import { HomeRecent } from "@/components/home/home-recent";
import { PersonalNotifications, type PersonalNotice } from "@/components/home/personal-notifications";
import { PersonalQuickActions } from "@/components/home/personal-quick-actions";
import { Button } from "@/components/ui/button";
import { Wheat } from "lucide-react";
import { freeCreateOptions } from "@/server/free-create";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false},referrer:"no-referrer"};

/**
 * The personal account's Home. Desktop keeps the welcome page with its buttons. Phones (the free app's Home tab, Harvest Mobile M10) show the personal
 * Home in Eden 31's order: your communities, the four quick-action tiles, then cards for continue learning, notifications and purchases. Every
 * block reads through a list that already exists (joined communities, each community's own notification list, My learning, purchases); the
 * activity feed, Help messages and the next event wait for their own server work. The welcome buttons live in the account menu on phones.
 */
export default async function Welcome({searchParams}:{searchParams:Promise<{from?:string}>}){
 const session=await pageSession("personal"),source=safeSourcePath((await searchParams).from),db=getDb(),profile=await getAccountProfile(db,session.user.id);
 const setupHref=`/account/onboarding${source==="/resources/start"?"":`?from=${encodeURIComponent(source)}`}`;
 if(profile.onboarding==="pending")redirect(setupHref);
 const t=await getTranslations("Invitations"),setup=await getTranslations("AccountProfile");
 // Phone (Harvest Mobile free app, default since 4 Dec 2026): the free app's top bar and dock on its Home tab, as on Discover and Coming soon.
 // FA-3: the + on Home offers what this person can create today (a post in a joined community that lets them post).
 const phone:FreePhoneProps|null=communitiesEnabled()?{tab:"home",page:"dashboard",signedIn:true,name:session.user.name,returnTo:"/account/welcome",create:await freeCreateOptions(db,session.user.id)}:null;
 const frame=phone?{header:<><p className="hidden items-center gap-2 text-base font-semibold lg:flex"><Wheat className="size-6 text-foreground" aria-hidden="true"/>{t("personalBrand")}</p><FreePhoneHeader {...phone}/></>,
  headerClassName:"max-lg:border-b-0 max-lg:[&>div]:flex-nowrap max-lg:[&>div]:px-3.5 max-lg:[&>div]:pt-2 max-lg:[&>div]:pb-3",mainClassName:`pt-4 pb-10 lg:py-16 ${phoneDockPadding}`,after:<FreePhoneDock {...phone}/>}:{};
 const welcome=<div className="space-y-6"><h1 className="text-3xl font-semibold">{t("welcomeTitle")}</h1><p className="max-w-prose">{t("welcomeBody")}</p>
 <div className="flex flex-wrap gap-3"><Button asChild className="min-h-11"><Link href="/resources/start" prefetch={false}>{t("resources")}</Link></Button><Button asChild variant="outline" className="min-h-11"><Link href="/account/profile">{t("profile")}</Link></Button>{communitiesEnabled()&&<><Button asChild variant="outline" className="min-h-11"><Link href="/discover" prefetch={false}>{t("discover")}</Link></Button><Button asChild variant="outline" className="min-h-11"><Link href="/account/communities" prefetch={false}>{t("myCommunities")}</Link></Button></>}{profile.onboarding==="skipped"&&<Button asChild variant="outline" className="min-h-11"><Link href={setupHref}>{setup("finishSetup")}</Link></Button>}{source!=="/resources/start"&&<Button asChild variant="outline" className="min-h-11"><Link href={source} prefetch={false}>{t("return")}</Link></Button>}<Button asChild variant="outline" className="min-h-11"><Link href="/connect/rights" prefetch={false}>{t("responseRights")}</Link></Button></div><PersonalSignOut/></div>;
 if(!phone)return <PublicFrame personal notice={false} {...frame}>{welcome}</PublicFrame>;
 return <PublicFrame personal notice={false} {...frame}><div className="max-lg:hidden">{welcome}</div><div className="lg:hidden">{await personalHome({userId:session.user.id,title:t("welcomeTitle"),
  extras:<div className="flex flex-col gap-2">{profile.onboarding==="skipped"&&<Button asChild variant="outline" className="min-h-11 w-full"><Link href={setupHref}>{setup("finishSetup")}</Link></Button>}{source!=="/resources/start"&&<Button asChild variant="outline" className="min-h-11 w-full"><Link href={source} prefetch={false}>{t("return")}</Link></Button>}</div>,
  hasExtras:profile.onboarding==="skipped"||source!=="/resources/start"})}</div></PublicFrame>;
}

/** The phone Home's blocks. A section always shows, empty or not (founder rule, 4 Dec 2026); a module that is switched off leaves its block out. */
async function personalHome({userId,title,extras,hasExtras}:{userId:string;title:string;extras:React.ReactNode;hasExtras:boolean}){
 const db=getDb(),t=await getTranslations("PersonalHome"),kinds=await getTranslations("Catalog.kinds");
 const catalog=freeCatalogEnabled();
 const [joined,courses,purchases]=await Promise.all([joinedCommunities(db,userId),catalog?listMyLearning(db,userId):null,catalog?listMyPurchases(db,userId):null]);
 // Each joined community's own notification list (the community bell's read), newest first across them. A community that refuses (left a moment
 // ago, switched off) adds nothing rather than failing the Home.
 const lists=await Promise.all(joined.slice(0,personalNoticeCommunities).map(async(community)=>{
  try{return (await listNotifications(db,userId,community.slug)).items.map((item):PersonalNotice=>({...item,slug:community.slug,community:community.name}));}catch{return [];}
 }));
 const notices=latestNotices(lists,personalHomeRows);
 const blocks:HomeBlock[]=[];
 blocks.push({id:"communities",on:"phone",labelledBy:"home-communities",node:<>
  <BlockHeading id="home-communities" title={t("yourCommunities")} href="/account/communities" seeAll={t("seeAll")}/>
  {joined.length?<CommunityShortcuts communities={joined.map((community)=>({id:community.slug,name:community.name,picture:null,href:`/communities/${community.slug}/forum`}))}/>:<HomeEmptyCard id="communities" text={t("noCommunities")}/>}
 </>});
 blocks.push({id:"quick",on:"phone",labelledBy:"home-quick",node:<><h2 id="home-quick" className="sr-only">{t("yourSpace")}</h2><PersonalQuickActions labelledBy="home-quick"/></>});
 if(courses)blocks.push({id:"learning",on:"phone",...(courses.length?{label:t("continueLearning")}:{labelledBy:"home-learning"}),node:courses.length?<LearningPathCard courses={courses}/>:<>
  <BlockHeading id="home-learning" title={t("continueLearning")} seeAll={t("seeAll")}/><HomeEmptyCard id="learning" text={t("noCourses")}/>
 </>});
 blocks.push({id:"notifications",on:"phone",labelledBy:"home-notifications",node:<>
  <BlockHeading id="home-notifications" title={t("notifications")} seeAll={t("seeAll")}/>
  {notices.length?<PersonalNotifications items={notices}/>:<HomeEmptyCard id="notifications" text={t("noNotifications")}/>}
 </>});
 if(purchases)blocks.push({id:"purchases",on:"phone",labelledBy:"home-purchases",node:<>
  <BlockHeading id="home-purchases" title={t("purchases")} href="/account/purchases" seeAll={t("seeAll")}/>
  {purchases.length?<HomeRecent rows={purchases.slice(0,personalHomeRows).map((item)=>({key:item.slug,kind:"product",title:item.title,meta:kinds(item.kind),href:`/products/${item.slug}`}))}/>
   :<HomeEmptyCard id="purchases" text={t("noPurchases")}/>}
 </>});
 if(hasExtras)blocks.push({id:"extras",on:"phone",node:extras});
 return <div data-personal-home=""><HomeDashboard title={title} blocks={blocks}/></div>;
}
