"use client";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { taskQueryParams, taskSorts, type TaskQuery } from "@/lib/crm-tasks";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ChipRow } from "@/components/discover/discover-chips";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";

/** URL-backed task filters. Every change resets to page 1. */
export function TaskToolbar({ query, members, currentUserId }: { query: TaskQuery; members: { id: string; name: string }[]; currentUserId: string }) {
  const t = useTranslations("Tasks");
  const router = useRouter(), pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(query.q), [seen, setSeen] = useState(query.q);
  if (query.q !== seen) { setSeen(query.q); setText(query.q); }
  function navigate(next: Partial<TaskQuery>) {
    const value = taskQueryParams({ ...query, page: 1, ...next }).toString();
    startTransition(() => router.push(value ? `${pathname}?${value}` : pathname));
  }
  const filtered = query.assignee !== "me" || query.status !== "open" || !!query.due || !!query.related || !!query.q;
  const [sortKey, descending] = [query.sort.replace(/^-/, ""), query.sort.startsWith("-")];
  // Phone list (prototype, founder 3 Dec 2026): Today, Upcoming, All and Completed chips with a round filter button (assignee, reset), under the
  // search (the page's PhoneListHead, founder 5 Dec 2026); the status, due, link and sort selects stay on wider screens.
  const chip = query.status === "done" ? "done" : query.due === "today" ? "today" : query.due === "upcoming" ? "upcoming" : query.due === "" && query.status === "open" ? "all" : "";
  const assigneeSelect = <NativeSelect aria-label={t("filterAssignee")} value={query.assignee === currentUserId ? "me" : query.assignee} onChange={(event) => navigate({ assignee: event.target.value })} className="h-9 w-40">
      <NativeSelectOption value="me">{t("assignedToMe")}</NativeSelectOption><NativeSelectOption value="any">{t("anyone")}</NativeSelectOption><NativeSelectOption value="none">{t("unassigned")}</NativeSelectOption>
      {members.filter((member) => member.id !== currentUserId).map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.name}</NativeSelectOption>)}
    </NativeSelect>;
  const reset = () => { setText(""); navigate({ assignee: "me", status: "open", due: "", related: "", q: "" }); };
  return <div {...phoneListFlat} className="flex flex-wrap items-center gap-2" aria-busy={pending} data-density="compact">
    <div {...phoneListSlot("chips")} className="hidden min-w-0 basis-full items-center gap-2 phone-list:flex">
    <ChipRow label={t("phoneChips")} labelHidden className="mx-0 min-w-0 flex-1 px-0" chips={([
      ["today", { status: "open", due: "today" }], ["upcoming", { status: "open", due: "upcoming" }], ["all", { status: "open", due: "" }], ["done", { status: "done", due: "" }],
    ] as const).map(([id, next]) => ({ id, label: t(`phoneChip.${id}`), active: chip === id, onSelect: () => navigate(next) }))} />
    {/* The assignee choice and reset live in a filter sheet behind a round button at the end of the chips (prototype). */}
    <Sheet>
      <SheetTrigger asChild><PhoneRoundButton label={t("phoneFilters")} data-task-filters><SlidersHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></SheetTrigger>
      <SheetContent side="bottom" aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto">
        <SheetHeader className="pb-0"><SheetTitle>{t("phoneFilters")}</SheetTitle></SheetHeader>
        <div className="flex flex-col gap-3 px-4 pb-4 [&_select]:h-11 [&_select]:w-full [&_[data-slot=native-select-wrapper]]:w-full">
          {assigneeSelect}
          {filtered && <SheetClose asChild><Button type="button" variant="outline" className="min-h-11" onClick={reset}>{t("resetFilters")}</Button></SheetClose>}
        </div>
      </SheetContent>
    </Sheet>
    </div>
    <form role="search" {...phoneListSlot("lead")} className="min-w-0 flex-1 basis-52 phone-list:basis-full" onSubmit={(event) => { event.preventDefault(); navigate({ q: text.trim() }); }}>
      <InputGroup className="h-9 border-transparent bg-muted phone-list:h-auto phone-list:rounded-[12px] phone-list:border-border phone-list:bg-card">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" aria-label={t("searchTasks")} placeholder={t("searchTasksPlaceholder")} value={text} maxLength={100} onChange={(event) => setText(event.target.value)} className="phone-list:h-11" />
        {text && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="phone-list:size-11" aria-label={t("clearSearch")} onClick={() => { setText(""); navigate({ q: "" }); }}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
      </InputGroup>
    </form>
    <span className="contents phone-list:hidden">
    {assigneeSelect}
    <NativeSelect aria-label={t("filterStatus")} value={query.status} onChange={(event) => navigate({ status: event.target.value as TaskQuery["status"] })} className="h-9 w-32">
      <NativeSelectOption value="open">{t("statuses.open")}</NativeSelectOption><NativeSelectOption value="done">{t("statuses.done")}</NativeSelectOption><NativeSelectOption value="all">{t("statuses.all")}</NativeSelectOption>
    </NativeSelect>
    <NativeSelect aria-label={t("filterDue")} value={query.due} onChange={(event) => navigate({ due: event.target.value as TaskQuery["due"] })} className="h-9 w-36">
      <NativeSelectOption value="">{t("dueFilters.any")}</NativeSelectOption><NativeSelectOption value="overdue">{t("dueFilters.overdue")}</NativeSelectOption>
      <NativeSelectOption value="today">{t("dueFilters.today")}</NativeSelectOption><NativeSelectOption value="upcoming">{t("dueFilters.upcoming")}</NativeSelectOption><NativeSelectOption value="none">{t("dueFilters.none")}</NativeSelectOption>
    </NativeSelect>
    <NativeSelect aria-label={t("filterRelated")} value={query.related} onChange={(event) => navigate({ related: event.target.value as TaskQuery["related"] })} className="h-9 w-40">
      <NativeSelectOption value="">{t("relatedFilters.any")}</NativeSelectOption><NativeSelectOption value="person">{t("relatedFilters.person")}</NativeSelectOption>
      <NativeSelectOption value="company">{t("relatedFilters.company")}</NativeSelectOption><NativeSelectOption value="deal">{t("relatedFilters.deal")}</NativeSelectOption><NativeSelectOption value="none">{t("relatedFilters.none")}</NativeSelectOption>
    </NativeSelect>
    <NativeSelect aria-label={t("sortTasks")} value={`${sortKey}:${descending ? "desc" : "asc"}`} onChange={(event) => { const [key, direction] = event.target.value.split(":"); navigate({ sort: direction === "desc" ? `-${key}` : key }); }} className="h-9 w-48">
      {taskSorts.flatMap((key) => (["asc", "desc"] as const).map((direction) => <NativeSelectOption key={`${key}:${direction}`} value={`${key}:${direction}`}>{t(`sorts.${key}.${direction}`)}</NativeSelectOption>))}
    </NativeSelect>
    {filtered && <Button size="sm" variant="ghost" className="h-9 text-muted-foreground" onClick={reset}>{t("resetFilters")}</Button>}
    </span>
  </div>;
}
