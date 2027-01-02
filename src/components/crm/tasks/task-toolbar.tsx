"use client";
import { useOrganizationsOn, usePipelinesOn } from "@/components/crm/people-features";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { PhoneSheetClose } from "@/components/phone-nav/phone-sheet";
import { taskQueryParams, taskSorts, type TaskQuery } from "@/lib/crm-tasks";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ArrowDownUp, Bell, Calendar, Check, ListChecks, Pencil } from "lucide-react";
import { PhoneQuickCards } from "@/components/phone-nav/phone-quick-cards";
import { ChipRow } from "@/components/discover/discover-chips";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { useNarrow } from "@/components/phone-nav/narrow";

/** Moves the list to another URL state (page 1); shared by the toolbar and the phone ••• sheet. */
function useTaskNavigate(query: TaskQuery) {
  const router = useRouter(), pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const navigate = (next: Partial<TaskQuery>) => {
    const value = taskQueryParams({ ...query, page: 1, ...next }).toString();
    startTransition(() => router.push(value ? `${pathname}?${value}` : pathname));
  };
  return { navigate, pending };
}

/** A wide-screen filter is as wide as what it shows, so no choice is cut; where the browser cannot size to the chosen one, as wide as its longest. */
const wideSelect = "h-9 w-auto [field-sizing:content]";

/** The phone's sort choices; desktop offers every direction in its own select. */
const phoneSorts = [["due", "asc"], ["priority", "desc"], ["created", "desc"], ["title", "asc"]] as const;

/** Due-date filter select shared by desktop toolbar and both phone filter menus. */
function TaskDueSelect({ value, onChange, className }: { value: TaskQuery["due"]; onChange: (due: TaskQuery["due"]) => void; className?: string }) {
  const t = useTranslations("Tasks");
  return <NativeSelect aria-label={t("filterDue")} value={value} onChange={(event) => onChange(event.target.value as TaskQuery["due"])} className={className}>
    <NativeSelectOption value="">{t("dueFilters.any")}</NativeSelectOption><NativeSelectOption value="overdue">{t("dueFilters.overdue")}</NativeSelectOption>
    <NativeSelectOption value="today">{t("dueFilters.today")}</NativeSelectOption><NativeSelectOption value="upcoming">{t("dueFilters.upcoming")}</NativeSelectOption><NativeSelectOption value="none">{t("dueFilters.none")}</NativeSelectOption>
  </NativeSelect>;
}

/** Linked-record filter select shared by desktop toolbar and both phone filter menus. */
function TaskRelatedSelect({ value, onChange, className }: { value: TaskQuery["related"]; onChange: (related: TaskQuery["related"]) => void; className?: string }) {
  const t = useTranslations("Tasks");
  const organizations = useOrganizationsOn(), pipelines = usePipelinesOn();
  return <NativeSelect aria-label={t("filterRelated")} value={value} onChange={(event) => onChange(event.target.value as TaskQuery["related"])} className={className}>
    <NativeSelectOption value="">{t("relatedFilters.any")}</NativeSelectOption><NativeSelectOption value="person">{t("relatedFilters.person")}</NativeSelectOption>
    {/* A switched-off feature is not offered; a list already filtered by it keeps the choice, so the box says what is shown. */}
    {(organizations || value === "company") && <NativeSelectOption value="company">{t("relatedFilters.company")}</NativeSelectOption>}{(pipelines || value === "deal") && <NativeSelectOption value="deal">{t("relatedFilters.deal")}</NativeSelectOption>}<NativeSelectOption value="none">{t("relatedFilters.none")}</NativeSelectOption>
  </NativeSelect>;
}

/** The phone ••• sheet (reference): the add first, then the sort rows, the assignee/due/link choices and reset. Drawn only with the unified menu. */
export function TaskMoreSheet({ query, members, currentUserId, title, listsHref, onEditList, round }: { query: TaskQuery; members: { id: string; name: string }[]; currentUserId: string; title: string; listsHref: string; /** Set while one list's tasks are shown. */ onEditList?: () => void; /** In the page header beside Back. */ round?: boolean }) {
  const t = useTranslations("Tasks");
  const { navigate } = useTaskNavigate(query);
  const filtered = query.assignee !== "any" || query.status !== "open" || !!query.due || !!query.related || !!query.q;
  const sorts = phoneSorts.map(([key, direction]) => {
    const sort = direction === "desc" ? `-${key}` : key;
    return { id: `sort-${key}`, label: t(`sorts.${key}.${direction}`), icon: ArrowDownUp, checked: query.sort === sort, onSelect: () => navigate({ sort }) };
  });
  const lists = [{ id: "lists", label: t("lists.title"), icon: ListChecks, href: listsHref }, ...(onEditList ? [{ id: "edit-list", label: t("lists.edit"), icon: Pencil, onSelect: onEditList }] : [])];
  return <PhoneMoreSheet title={title} round={round} actions={[...lists, ...sorts]}>
    <div className="flex flex-col gap-3 py-3">
      <NativeSelect aria-label={t("filterAssignee")} value={query.assignee === currentUserId ? "me" : query.assignee} onChange={(event) => navigate({ assignee: event.target.value })} className="h-11 w-full">
        <NativeSelectOption value="me">{t("assignedToMe")}</NativeSelectOption><NativeSelectOption value="any">{t("anyone")}</NativeSelectOption><NativeSelectOption value="none">{t("unassigned")}</NativeSelectOption>
        {members.filter((member) => member.id !== currentUserId).map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.name}</NativeSelectOption>)}
      </NativeSelect>
      <TaskDueSelect value={query.due} onChange={(due) => navigate({ due })} className="h-11 w-full" />
      <TaskRelatedSelect value={query.related} onChange={(related) => navigate({ related })} className="h-11 w-full" />
      {filtered && <PhoneSheetClose asChild><Button type="button" variant="outline" className="min-h-11" onClick={() => navigate({ assignee: "any", status: "open", due: "", related: "", q: "" })}>{t("resetFilters")}</Button></PhoneSheetClose>}
    </div>
  </PhoneMoreSheet>;
}

/** URL-backed task filters. Every change resets to page 1. */
export function TaskToolbar({ query, members, currentUserId, counts }: { query: TaskQuery; members: { id: string; name: string }[]; currentUserId: string; /** The four phone cards; each opens the list with that chip. */ counts?: { today: number; overdue: number; upcoming: number; done: number } }) {
  const t = useTranslations("Tasks");
  const { navigate, pending } = useTaskNavigate(query);
  const pathname = usePathname();
  const narrow = useNarrow();
  const [text, setText] = useState(query.q), [seen, setSeen] = useState(query.q);
  if (query.q !== seen) { setSeen(query.q); setText(query.q); }
  const filtered = query.assignee !== "any" || query.status !== "open" || !!query.due || !!query.related || !!query.q;
  const [sortKey, descending] = [query.sort.replace(/^-/, ""), query.sort.startsWith("-")];
  // Phone list (prototype, founder 3 Dec 2026): Today, Upcoming, All and Completed chips with a round filter button (assignee, due, link, reset), under the
  // search (the page's PhoneListHead, founder 5 Dec 2026); the status, due, link and sort selects stay on wider screens.
  const chip = query.status === "done" ? "done" : query.due === "today" ? "today" : query.due === "overdue" ? "overdue" : query.due === "upcoming" ? "upcoming" : query.due === "" && query.status === "open" ? (query.assignee === "any" ? "all" : query.assignee === "me" || query.assignee === currentUserId ? "mine" : "") : "";
  const assigneeSelect = <NativeSelect aria-label={t("filterAssignee")} value={query.assignee === currentUserId ? "me" : query.assignee} onChange={(event) => navigate({ assignee: event.target.value })} className={wideSelect}>
      <NativeSelectOption value="me">{t("assignedToMe")}</NativeSelectOption><NativeSelectOption value="any">{t("anyone")}</NativeSelectOption><NativeSelectOption value="none">{t("unassigned")}</NativeSelectOption>
      {members.filter((member) => member.id !== currentUserId).map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.name}</NativeSelectOption>)}
    </NativeSelect>;
  const reset = () => { setText(""); navigate({ assignee: "any", status: "open", due: "", related: "", q: "" }); };
  const quickCards = counts ? ([["today", ListChecks, "violet", { status: "open", due: "today" }], ["overdue", Bell, "rose", { status: "open", due: "overdue" }], ["upcoming", Calendar, "orange", { status: "open", due: "upcoming" }], ["done", Check, "green", { status: "done", due: "" }]] as const)
        .map(([id, icon, tone, next]) => ({ id, label: t(`phoneChip.${id}`), count: counts[id], icon, tone, href: `${pathname}?${taskQueryParams({ ...query, page: 1, ...next }).toString()}` })) : [];
  return <div {...phoneListFlat} className="flex flex-wrap items-center gap-2" aria-busy={pending} data-density="compact">
    {/* Desktop: the same four counts as the phone; a click sets that filter. */}
    {counts && <PhoneQuickCards className="w-full max-lg:hidden [&_a]:shadow-soft" columns={4} large attribute="data-task-desktop-card" cards={quickCards} />}
    <div {...phoneListSlot("chips")} className="hidden min-w-0 basis-full items-center gap-2 phone-list:flex [[data-unified-phone]_&]:flex-col [[data-unified-phone]_&]:items-stretch [[data-unified-phone]_&]:gap-3">
    {counts && <PhoneQuickCards className="hidden w-full [[data-unified-phone]_&]:grid" columns={2} large hero data-phone-quick="" attribute="data-task-quick-card"
      cards={quickCards} />}
    <ChipRow label={t("phoneChips")} labelHidden className="mx-0 min-w-0 flex-1 px-0" chips={([
      ["all", { assignee: "any", status: "open", due: "" }], ["mine", { assignee: "me", status: "open", due: "" }], ["today", { status: "open", due: "today" }], ["overdue", { status: "open", due: "overdue" }], ["upcoming", { status: "open", due: "upcoming" }], ["done", { status: "done", due: "" }],
    ] as const).map(([id, next]) => ({ id, label: t(`phoneChip.${id}`), active: chip === id, onSelect: () => navigate(next) }))} />
    {/* The assignee, due date, linked record and reset live in a filter sheet behind a round button at the end of the chips (prototype). */}
    <Sheet>
      <SheetTrigger asChild><PhoneRoundButton label={t("phoneFilters")} data-task-filters className="[[data-unified-phone]_&]:hidden"><SlidersHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></SheetTrigger>
      <SheetContent side="bottom" aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto">
        <SheetHeader className="pb-0"><SheetTitle>{t("phoneFilters")}</SheetTitle></SheetHeader>
        <div className="flex flex-col gap-3 px-4 pb-4 [&_select]:h-11 [&_select]:w-full [&_[data-slot=native-select-wrapper]]:w-full">
          {assigneeSelect}
          <TaskDueSelect value={query.due} onChange={(due) => navigate({ due })} className="h-11 w-full" />
          <TaskRelatedSelect value={query.related} onChange={(related) => navigate({ related })} className="h-11 w-full" />
          {filtered && <SheetClose asChild><Button type="button" variant="outline" className="min-h-11" onClick={reset}>{t("resetFilters")}</Button></SheetClose>}
        </div>
      </SheetContent>
    </Sheet>
    </div>
    <form role="search" {...phoneListSlot("lead")} className="min-w-0 flex-1 basis-40 phone-list:basis-full lg:max-xl:basis-full" onSubmit={(event) => { event.preventDefault(); navigate({ q: text.trim() }); }}>
      <InputGroup className="h-9 border-transparent bg-muted phone-list:h-auto phone-list:rounded-[12px] phone-list:border-border phone-list:bg-card">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" aria-label={t("searchTasks")} placeholder={narrow ? t("searchTasksPhone") : t("searchTasksPlaceholder")} value={text} maxLength={100} onChange={(event) => setText(event.target.value)} className="phone-list:h-11" />
        {text && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="phone-list:size-11" aria-label={t("clearSearch")} onClick={() => { setText(""); navigate({ q: "" }); }}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
      </InputGroup>
    </form>
    <span className="contents phone-list:hidden">
    {assigneeSelect}
    <NativeSelect aria-label={t("filterStatus")} value={query.status} onChange={(event) => navigate({ status: event.target.value as TaskQuery["status"] })} className={wideSelect}>
      <NativeSelectOption value="open">{t("statuses.open")}</NativeSelectOption><NativeSelectOption value="done">{t("statuses.done")}</NativeSelectOption><NativeSelectOption value="all">{t("statuses.all")}</NativeSelectOption>
    </NativeSelect>
    <TaskDueSelect value={query.due} onChange={(due) => navigate({ due })} className={wideSelect} />
    <TaskRelatedSelect value={query.related} onChange={(related) => navigate({ related })} className={wideSelect} />
    <NativeSelect aria-label={t("sortTasks")} value={`${sortKey}:${descending ? "desc" : "asc"}`} onChange={(event) => { const [key, direction] = event.target.value.split(":"); navigate({ sort: direction === "desc" ? `-${key}` : key }); }} className={wideSelect}>
      {taskSorts.flatMap((key) => (["asc", "desc"] as const).map((direction) => <NativeSelectOption key={`${key}:${direction}`} value={`${key}:${direction}`}>{t(`sorts.${key}.${direction}`)}</NativeSelectOption>))}
    </NativeSelect>
    {filtered && <Button size="sm" variant="ghost" className="h-9 text-muted-foreground" onClick={reset}>{t("resetFilters")}</Button>}
    </span>
  </div>;
}
