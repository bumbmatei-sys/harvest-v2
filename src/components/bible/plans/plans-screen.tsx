/** Harvest-owned composition: the shared PillRow, PhoneRoundButton and EmptyState, shadcn Carousel, AspectRatio, Progress, Input and Button. Notes: docs/ui-sources. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations, useFormatter } from "next-intl";
import { ArrowLeft, Bookmark, BookmarkCheck, BookOpen, ChevronRight, Search, Star, X } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Button } from "@/components/ui/button";
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from "@/components/ui/carousel";
import { chipLook } from "@/components/ui/chip-look";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { withoutHarvestMarks } from "@/lib/back-layers";
import { bookByCode } from "@/lib/bible/books";
import { PLAN_TOPICS } from "@/lib/reading-plan";
import { cn } from "@/lib/utils";
import { ReaderPills } from "../reader-toolbar";
import { PlanCover } from "./plan-cover";
import { PlanRow, planHref } from "./plan-rows";
import { useSavedPlans } from "./save-plan";

export type FoundPlan = { id: string; title: string; ministry: string; days: number; cover: string | null; topics: string[]; books: string[]; publishedAt: string | null };
export type RunningPlan = { id: string; title: string | null; cover: string | null; days: number; day: number; read: number; finishedAt: string | null; stars: number | null };

const views = ["mine", "find", "saved", "completed"] as const;
type View = (typeof views)[number];
/** A collection is a filter of the approved plans: a topic, a book, the newest or a testament. */
const inTestament = (plan: FoundPlan, testament: "old" | "new") => plan.books.length > 0 && plan.books.every((code) => bookByCode(code)?.testament === testament);
const newest = (plans: FoundPlan[]) => [...plans].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));

const address = (query: Record<string, string>) => { const search = new URLSearchParams(query).toString(); return `/bible/plans${search ? `?${search}` : ""}`; };
/** A move inside the screen: the address changes (so Back returns), the page is not asked again. */
function show(event: React.MouseEvent | null, query: Record<string, string>) {
  if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)) return;
  event?.preventDefault();
  window.history.pushState(withoutHarvestMarks(window.history.state), "", address(query));
  window.scrollTo(0, 0);
}
function CollectionLink({ query, className, children, label }: { query: Record<string, string>; className?: string; children: React.ReactNode; label?: string }) {
  return <Link href={address(query)} prefetch={false} aria-label={label} onClick={(event) => show(event, query)} className={className}>{children}</Link>;
}

function Shelf({ title, query, children }: { title: string; query: Record<string, string>; children: React.ReactNode }) {
  const t = useTranslations("ReadingPlans");
  return <section data-plan-shelf={title} className="space-y-1">
    <div className="flex items-center justify-between gap-3">
      <h2 className="min-w-0 truncate text-lg font-semibold">{title}</h2>
      <CollectionLink query={query} label={t("seeAllNamed", { name: title })} className="flex min-h-11 shrink-0 items-center gap-0.5 text-sm text-muted-foreground outline-none focus-visible:underline">
        {t("seeAll")}<ChevronRight aria-hidden="true" className="size-4" /></CollectionLink>
    </div>
    {children}
  </section>;
}
/** A row that swipes sideways and snaps; it runs to the screen's edges on phones. */
const sideways = "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden";

function Featured({ plans, saved, onSave }: { plans: FoundPlan[]; saved: Set<string>; onSave: (id: string) => void }) {
  const t = useTranslations("ReadingPlans");
  const [api, setApi] = useState<CarouselApi>(), [at, setAt] = useState(0);
  useEffect(() => {
    if (!api) return;
    const select = () => setAt(api.selectedScrollSnap());
    api.on("select", select); api.on("reInit", select);
    return () => { api.off("select", select); api.off("reInit", select); };
  }, [api]);
  return <section aria-label={t("featured")} data-plan-featured="">
    <Carousel setApi={setApi} opts={{ align: "start", containScroll: "trimSnaps" }} className="-mx-4 lg:mx-0">
      {/* The first card starts at the page's own edge, the next one peeks in. */}
      <CarouselContent className="ml-0 px-4 lg:px-0">{plans.map((plan) => <CarouselItem key={plan.id} className="basis-[90%] pr-3 pl-0 lg:basis-1/2 xl:basis-[45%]">
        <div className="relative">
          <AspectRatio ratio={16 / 9} className="overflow-hidden rounded-2xl shadow-soft"><PlanCover id={plan.id} title={plan.title} cover={plan.cover} /></AspectRatio>
          <div className="mt-1 flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon" className="relative z-10 size-11 shrink-0 rounded-full" aria-pressed={saved.has(plan.id)}
              aria-label={t(saved.has(plan.id) ? "unsavePlan" : "savePlan", { title: plan.title })} onClick={() => onSave(plan.id)}>
              {saved.has(plan.id) ? <BookmarkCheck aria-hidden="true" className="size-5 text-primary" /> : <Bookmark aria-hidden="true" className="size-5" />}</Button>
            <Link href={planHref(plan.id)} prefetch={false} className="min-w-0 flex-1 truncate py-3 text-[15px] font-medium outline-none after:absolute after:inset-0 focus-visible:underline">{plan.title}</Link>
          </div>
        </div>
      </CarouselItem>)}</CarouselContent>
    </Carousel>
    {plans.length > 1 && <div aria-hidden="true" className="flex justify-center gap-1.5">{plans.map((plan, index) =>
      <span key={plan.id} className={cn("h-1.5 rounded-full transition-all motion-reduce:transition-none", index === at ? "w-4 bg-foreground" : "w-1.5 bg-muted-foreground/40")} />)}</div>}
  </section>;
}

function Find({ plans, saved, onSave }: { plans: FoundPlan[]; saved: Set<string>; onSave: (id: string) => void }) {
  const t = useTranslations("ReadingPlans");
  const recent = newest(plans);
  // Only collections that have real approved plans are shown.
  const topics = PLAN_TOPICS.map((topic) => ({ topic, plans: plans.filter((plan) => plan.topics.includes(topic)) })).filter((item) => item.plans.length);
  const books = [...new Set(plans.flatMap((plan) => plan.books))].map((code) => ({ code, name: bookByCode(code)?.name ?? code, plans: plans.filter((plan) => plan.books.includes(code)) }))
    .sort((a, b) => b.plans.length - a.plans.length || a.name.localeCompare(b.name));
  const chips = [{ query: { set: "new" }, label: t("newest") },
    ...(plans.some((plan) => inTestament(plan, "new")) ? [{ query: { set: "nt" }, label: t("newTestament") }] : []),
    ...(plans.some((plan) => inTestament(plan, "old")) ? [{ query: { set: "ot" }, label: t("oldTestament") }] : []),
    ...topics.map(({ topic }) => ({ query: { topic }, label: t(`topic.${topic}`) }))];
  const shelves = [...books.map((book) => ({ key: book.code, title: book.name, query: { book: book.code }, plans: book.plans })),
    ...topics.map(({ topic, plans: found }) => ({ key: topic, title: t(`topic.${topic}`), query: { topic }, plans: found }))]
    .sort((a, b) => b.plans.length - a.plans.length).slice(0, 6);
  if (!plans.length) return <EmptyState illustration="emptyReading" icon={BookOpen} headingLevel={2} title={t("noneYet")} />;
  return <div className="space-y-6">
    <Featured plans={recent.slice(0, 6)} saved={saved} onSave={onSave} />
    <Shelf title={t("newest")} query={{ set: "new" }}>
      <ul className={sideways}>{recent.slice(0, 12).map((plan) => <li key={plan.id} className="w-32 shrink-0 snap-start lg:w-40">
        <Link href={planHref(plan.id)} prefetch={false} className="block outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <AspectRatio ratio={1} className="overflow-hidden rounded-2xl shadow-soft"><PlanCover id={plan.id} title={plan.title} cover={plan.cover} /></AspectRatio>
          <span className="mt-1.5 block text-xs text-muted-foreground">{t("days", { count: plan.days })}</span>
          <span className="line-clamp-2 text-sm leading-snug font-medium">{plan.title}</span>
        </Link>
      </li>)}</ul>
    </Shelf>
    {topics.length > 0 && <nav aria-label={t("topics")} data-plan-topics="">
      {/* Two rows of coloured tiles that swipe together, in the palette's five illustration colours. */}
      <ul className={cn(sideways, "grid auto-cols-[9.5rem] grid-flow-col gap-2", topics.length > 2 ? "grid-rows-2" : "grid-rows-1")}>{topics.map(({ topic }, index) => <li key={topic} className="snap-start">
        <CollectionLink query={{ topic }} className="block rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="flex h-16 items-center rounded-2xl px-4 text-[15px] font-semibold text-[var(--ink)]" style={{ "--ink": `var(--art-${index % 5 + 1}-ink)`,
            backgroundImage: `linear-gradient(135deg, var(--art-${index % 5 + 1}-from), var(--art-${index % 5 + 1}-to))` } as React.CSSProperties}>{t(`topic.${topic}`)}</span>
        </CollectionLink>
      </li>)}</ul>
    </nav>}
    <nav aria-label={t("collections")}>
      <ul className={cn(sideways, "gap-2 py-0.5 lg:flex-wrap")}>{chips.map((chip) => <li key={chip.label} className="shrink-0">
        <CollectionLink query={chip.query as Record<string, string>} className="flex h-11 items-center outline-none focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-ring">
          <span className={cn(chipLook, "flex h-9 items-center px-4 text-sm font-medium")}>{chip.label}</span>
        </CollectionLink>
      </li>)}</ul>
    </nav>
    {shelves.map((shelf) => <Shelf key={shelf.key} title={shelf.title} query={shelf.query as Record<string, string>}>
      {/* Three rows to a page, swiping sideways; a single column of plans stays a plain list. */}
      <ul className={cn(sideways, "grid grid-flow-col gap-x-4 gap-y-0", shelf.plans.length > 2 ? "grid-rows-3" : shelf.plans.length === 2 ? "grid-rows-2" : "grid-rows-1",
        shelf.plans.length > 3 ? "auto-cols-[88%] lg:auto-cols-[32%]" : "auto-cols-[100%] lg:auto-cols-[32%]")}>
        {shelf.plans.slice(0, 12).map((plan) => <li key={plan.id} className="min-w-0 snap-start"><PlanRow plan={plan} /></li>)}
      </ul>
    </Shelf>)}
  </div>;
}

function Mine({ running, covers }: { running: RunningPlan[]; covers: FoundPlan[] }) {
  const t = useTranslations("ReadingPlans");
  if (!running.length) return <div className="relative mx-auto max-w-md overflow-hidden rounded-3xl border bg-card text-center shadow-soft" data-plan-none="">
    {/* Real covers fading into the card; our drawing where there are none. */}
    <div aria-hidden="true" className="grid h-52 grid-cols-3 gap-2 p-3 [mask-image:linear-gradient(to_bottom,black_35%,transparent)]">
      {Array.from({ length: 6 }, (_, index) => { const plan = covers.length ? covers[index % covers.length] : null; return <span key={index} className="h-24 overflow-hidden rounded-xl">
        <PlanCover id={plan?.id ?? `drawn-${index}`} title="" cover={plan?.cover ?? null} /></span>; })}
    </div>
    <div className="-mt-8 space-y-2 px-6 pb-6">
      <BookOpen aria-hidden="true" className="mx-auto size-8 text-primary" />
      <h2 className="text-lg font-semibold">{t("noPlansTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("noPlansLine")}</p>
      <Button type="button" className="mt-2 min-h-11 w-full rounded-full" onClick={() => show(null, { view: "find" })}>{t("findPlan")}</Button>
    </div>
  </div>;
  return <ul className="grid gap-3 lg:grid-cols-2">{running.map((plan) => <li key={plan.id}>
    <Link href={plan.title ? `${planHref(plan.id)}/overview` : planHref(plan.id)} prefetch={false} data-plan-running={plan.id}
      className="flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="size-20 shrink-0 overflow-hidden rounded-xl"><PlanCover id={plan.id} title={plan.title ?? ""} cover={plan.cover} /></span>
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="line-clamp-2 text-[15px] leading-snug font-semibold">{plan.title ?? t("unavailable")}</span>
        {plan.title && <><span className="block text-xs text-muted-foreground">{t("dayOf", { day: plan.day, total: plan.days })}</span>
          <Progress value={(plan.read / plan.days) * 100} className="h-1" aria-label={t("progressLabel")} /></>}
      </span>
    </Link>
  </li>)}</ul>;
}

export function PlansScreen({ signedIn, plans, running, saved: savedCards, completed }: { signedIn: boolean; plans: FoundPlan[]; running: RunningPlan[]; saved: FoundPlan[]; completed: RunningPlan[] }) {
  const t = useTranslations("ReadingPlans"), format = useFormatter(), params = useSearchParams();
  const { saved, toggle } = useSavedPlans(savedCards.map((plan) => plan.id), signedIn);
  const [searching, setSearching] = useState(false), [query, setQuery] = useState("");
  const view: View = views.find((item) => item === params.get("view")) ?? "find";
  const topic = PLAN_TOPICS.find((item) => item === params.get("topic")), book = bookByCode(params.get("book") ?? ""), set = params.get("set");
  const collection = topic ? { title: t(`topic.${topic}`), plans: plans.filter((plan) => plan.topics.includes(topic)) }
    : book ? { title: book.name, plans: plans.filter((plan) => plan.books.includes(book.code)) }
    : set === "new" ? { title: t("newest"), plans: newest(plans) }
    : set === "nt" || set === "ot" ? { title: t(set === "nt" ? "newTestament" : "oldTestament"), plans: plans.filter((plan) => inTestament(plan, set === "nt" ? "new" : "old")) }
    : null;
  const found = query.trim() ? plans.filter((plan) => `${plan.title} ${plan.ministry}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) : null;
  // A plan saved on this screen joins the list at once; one removed leaves it.
  const savedList = [...savedCards.filter((plan) => saved.has(plan.id)), ...plans.filter((plan) => saved.has(plan.id) && !savedCards.some((card) => card.id === plan.id))];

  const list = (rows: FoundPlan[], empty: string) => rows.length ? <ul className="grid gap-x-6 lg:grid-cols-2">{rows.map((plan) => <li key={plan.id}><PlanRow plan={plan} /></li>)}</ul>
    : <EmptyState illustration="emptyReading" icon={BookOpen} headingLevel={2} title={empty} />;

  return <div className="mx-auto w-full max-w-2xl space-y-4 lg:max-w-5xl" data-plans-screen="">
    {/* The Bible's own three tabs stay, so Read, Plans and Saved feel like one app. */}
    <ReaderPills signedIn={signedIn} page="plans" />
    <div className="flex min-h-11 items-center gap-2">
      {searching ? <>
        <Input autoFocus type="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { setSearching(false); setQuery(""); } }}
          aria-label={t("search")} placeholder={t("search")} className="h-11 flex-1 rounded-full px-4" />
        <PhoneRoundButton label={t("back")} onClick={() => { setSearching(false); setQuery(""); }}><X aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
      </> : <>
        {collection && <PhoneRoundButton label={t("back")} onClick={() => show(null, {})}><ArrowLeft aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>}
        <h1 className="min-w-0 flex-1 truncate text-[30px] leading-tight font-bold tracking-tight">{collection ? collection.title : t("title")}</h1>
        <PhoneRoundButton label={t("search")} onClick={() => setSearching(true)}><Search aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
      </>}
    </div>
    {found ? <div aria-live="polite">{list(found, t("noMatches"))}</div>
      : collection ? list(collection.plans, t("noneYet"))
      : <>
        <Tabs value={view} onValueChange={(next) => show(null, next === "find" ? {} : { view: next })}>
          <TabsList aria-label={t("views")}>{views.map((item) => <TabsTrigger key={item} value={item}>{t(item === "mine" ? "myPlans" : item === "find" ? "find" : item === "saved" ? "saved" : "completedTab")}</TabsTrigger>)}</TabsList>
          <TabsContent value={view} className="mt-2">
        {view === "find" ? <Find plans={plans} saved={saved} onSave={(id) => void toggle(id)} />
          : view === "mine" ? <Mine running={running} covers={newest(plans)} />
          : view === "saved" ? list(savedList, t("noSaved"))
          : completed.length ? <ul className="grid gap-x-6 lg:grid-cols-2">{completed.map((plan) => <li key={plan.id}>
              <PlanRow finished start={false} plan={{ id: plan.id, title: plan.title ?? t("unavailable"), days: plan.days, cover: plan.cover }} note={<span className="flex items-center gap-2 text-xs text-muted-foreground">
                {plan.finishedAt && t("finishedOn", { date: format.dateTime(new Date(plan.finishedAt), { day: "numeric", month: "short", year: "numeric" }) })}
                {plan.stars !== null && <span role="img" aria-label={t("stars", { count: plan.stars })} className="flex text-primary">{Array.from({ length: plan.stars }, (_, index) => <Star key={index} aria-hidden="true" className="size-3 fill-current" />)}</span>}
              </span>} />
            </li>)}</ul> : <EmptyState illustration="emptyReading" icon={BookOpen} headingLevel={2} title={t("noCompleted")} />}
          </TabsContent>
        </Tabs>
      </>}
  </div>;
}
