"use client";
import { shownPlan } from "@/lib/campaign-budget";
import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { Download, Ellipsis, Plus } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { useOnce } from "@/hooks/use-once";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { mergedHistoryState } from "@/lib/back-layers";
import { cn } from "@/lib/utils";
import type { BudgetCategory, CampaignBudgetView } from "@/lib/campaign-budget";
import { dayDate } from "@/lib/ministry-ledger";
import { wholeMoney } from "@/lib/money-screen";
import {
  barFill, figuresByCurrency, isIncome, moneyFilters, netFunds, overBy, percentSpent, shownCategories, visibleTransactions, voidedTransactions,
  type MoneyFilter, type MoneyTransaction,
} from "@/lib/money-screen";
import { moneyStyles } from "./money-styles";
import { Button } from "@/components/ui/button";
import { ChipRow } from "@/components/discover/discover-chips";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Line, MoneyForm, MoneySheet, PlanForm, TransactionDetail, sheetButton, type FormResult } from "./money-sheets";
import { useOnNewServerData } from "@/hooks/use-server-rows";
import { downloadOnClick } from "@/lib/download";

export type MoneyProject = { id: string; name: string };
export type MoneyData = { view: CampaignBudgetView; transactions: MoneyTransaction[] | null };
type Sheet = { kind: "gift" } | { kind: "expense"; edit?: MoneyTransaction } | { kind: "detail"; row: MoneyTransaction } | { kind: "void"; row: MoneyTransaction }
  | { kind: "record" } | { kind: "plan" } | { kind: "info" } | { kind: "voided" } | { kind: "more" };

const link = "min-h-11 border-0 bg-transparent px-1 text-[13px] font-semibold text-[var(--money-link)]";
const card = "my-3 overflow-hidden rounded-[17px] border border-[var(--money-line)] bg-[var(--money-card)] shadow-soft";

function Bar({ spent, planned }: { spent: string; planned: string }) {
  const over = BigInt(spent) > BigInt(planned);
  return <div className="my-[11px] mb-[7px] h-1.5 overflow-hidden rounded-[5px] bg-[var(--money-track)]" role="presentation">
    <i className="block h-full rounded-[5px]" style={{ width: `${barFill(spent, planned)}%`, background: over ? "var(--money-over)" : "var(--money-bar)" }} />
  </div>;
}

/**
 * Finance and Project budget (founder mockup docs/design/money/money-reference.html): two views of one project's money. Both read the same budget view and
 * transaction list, so the totals match exactly. Owners and admins see the transactions and record gifts and expenses; everyone else with campaign access
 * sees plan, spent and remaining (Funds raised and the ledger need finance access).
 */
export function MoneyScreen({ tenantId, projects, initialId, initialData, initialTab, today, canExport, canCreate, initialRecord }: {
  tenantId: string; projects: MoneyProject[]; initialId: string; initialData: MoneyData; initialTab: "finance" | "budget"; today: string; canExport: boolean; /** campaigns:write: without it no "New project" is offered. */ canCreate: boolean; initialRecord: "gift" | "expense" | null;
}) {
  const t = useTranslations("Money"), format = useFormatter(), locale = useLocale(), request = useRequest();
  const [projectId, setProjectId] = useState(initialId), [data, setData] = useState(initialData), [tab, setTab] = useState(initialTab);
  const [filter, setFilter] = useState<MoneyFilter>("all"), [sheet, setSheetState] = useState<Sheet | null>(() => initialRecord && initialData.view.manage && initialData.transactions !== null && initialData.view.currency !== null ? { kind: initialRecord } : null), [message, setMessage] = useState(""), [state, setState] = useState<"ready" | "loading" | "error">("ready");
  const seq = useRef(0), sheetOpen = useRef(sheet !== null), opener = useRef<HTMLElement | null>(null), transactionsHeading = useRef<HTMLHeadingElement>(null), mainRef = useRef<HTMLDivElement>(null);
  // Focus: a sheet takes focus when it opens (the dialog does); closing returns it to what opened it, or to the Transactions heading when that row is gone.
  const setSheet = (next: Sheet | null) => {
    if (next && !sheetOpen.current) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheetOpen.current = next !== null;
    setSheetState(next);
  };
  const returnFocus = (event: Event) => {
    event.preventDefault();
    const target = opener.current?.isConnected && opener.current !== document.body ? opener.current : transactionsHeading.current ?? mainRef.current;
    target?.focus();
  };
  // The + in the top row opens a small sheet: Record gift first, Record expense second. Create's "Expense" row asks for the expense form itself (the sheet, with
  // its "new project" line, only where nothing can be recorded yet). The shell's floating + is hidden here (moneyStyles).
  useCreateIntent("expense", () => setSheet(data.view.manage && data.transactions !== null && data.view.currency !== null ? { kind: "expense" } : { kind: "record" }), canExport);
  const { view, transactions } = data, currency = view.currency, manage = view.manage && transactions !== null;
  const project = projects.find((entry) => entry.id === projectId) ?? projects[0];
  const money = (cents: string, of: string | null = currency) => wholeMoney(cents, of, locale);
  const budgetTab = tab === "budget";

  const api = `/api/workspaces/${tenantId}/campaigns`;
  const load = useCallback(async (id: string) => {
    const mine = ++seq.current;
    setState("loading");
    const budget = await request<CampaignBudgetView>(`${api}/${id}/budget`, { method: "GET" });
    const list = budget.ok && budget.data.manage ? await request<{ transactions: MoneyTransaction[] }>(`${api}/${id}/budget/transactions`, { method: "GET" }) : null;
    if (mine !== seq.current) return;
    if (!budget.ok || (list && !list.ok)) { setState("error"); return; }
    setData({ view: budget.data, transactions: list && list.ok ? list.data.transactions : null });
    setState("ready");
  }, [api, request]);
  // Something was saved outside these sheets, such as an expense from Create: read this project's money again.
  useOnNewServerData(initialData, () => void load(projectId));
  const changeProject = (id: string) => { setProjectId(id); setFilter("all"); setMessage(""); void load(id); syncUrl(tab, id); };
  const changeTab = (next: "finance" | "budget") => { setTab(next); setFilter("all"); setMessage(""); syncUrl(next, projectId); window.scrollTo(0, 0); };
  const done = (text: string, removed = false) => { if (removed) opener.current = null; setSheet(null); setMessage(text); void load(projectId); window.scrollTo(0, 0); };

  const raised = view.raisedCents, spent = view.totals.spentCents, { estimate, plannedCents: planned, remainingCents: remaining } = shownPlan(view);
  const figures = figuresByCurrency({ currency, raisedCents: raised, spentCents: spent, plannedCents: planned, remainingCents: remaining }, view.otherCurrencies ?? []);
  const percent = percentSpent(figures[0]!.spentCents, figures[0]!.plannedCents);
  const rows = useMemo(() => visibleTransactions(transactions ?? [], filter), [transactions, filter]);
  const voided = useMemo(() => voidedTransactions(transactions ?? []), [transactions]);
  // Each currency on its own line at the same size, on every card.
  const stats: [string, { currency: string | null; text: string; tone: string }[]][] = [
    [t("fundsRaised"), figures.map((of) => ({ currency: of.currency, text: of.raisedCents === null ? t("symbols.empty") : money(of.raisedCents, of.currency), tone: "text-[var(--money-green)]" }))],
    [t("expenses"), figures.map((of) => ({ currency: of.currency, text: money(of.spentCents, of.currency), tone: "" }))],
    [t("plannedBudget"), figures.map((of) => ({ currency: of.currency, text: money(of.plannedCents, of.currency), tone: "" }))],
    [t("budgetRemaining"), figures.map((of) => ({ currency: of.currency, text: money(of.remainingCents, of.currency), tone: BigInt(of.remainingCents) < 0n ? "text-[var(--money-red)]" : "" }))],
  ];
  const categories = shownCategories(view.categories);
  const lineOf = new Map(view.lines.map((line) => [line.category, line]));

  // While a save runs the sheet cannot be dismissed.
  const [saving, setSaving] = useState(false);
  async function track(save: Promise<FormResult>) {
    setSaving(true);
    try { return await save; } finally { setSaving(false); }
  }
  const once = useOnce(), errors = useTranslations("SaveAnswer");
  async function recordGift(value: { amountCents: string; name: string; kind: string; date: string; key: string }): Promise<FormResult> {
    const result = await request(`/api/workspaces/${tenantId}/giving/gifts`, { method: "POST", headers: { "Idempotency-Key": `money.${value.key}` },
      body: { amountCents: value.amountCents, giftDate: value.date, supporterName: value.name || undefined, methodLabel: t(`methods.${value.kind}`), currency: view.currency, campaignId: projectId, confirmed: true } });
    if (once.answered(result)) return errors("maybeSavedSafe");
    if (!result.ok) return result.status === 409 && once.unanswered() ? errors("alreadySavedWithOtherDetails") : result.error;
    done(t("recorded.gift", { amount: money(value.amountCents) })); return null;
  }
  async function recordExpense(value: { amountCents: string; name: string; kind: string; date: string; key: string }, edit?: MoneyTransaction): Promise<FormResult> {
    const body = { amountCents: value.amountCents, spentOn: value.date, category: value.kind, description: value.name };
    const result = edit ? await request(`${api}/${projectId}/budget/expenses/${edit.id}`, { method: "PATCH", body: { ...body, version: edit.version } })
      : await request(`${api}/${projectId}/budget/expenses`, { method: "POST", headers: { "Idempotency-Key": `money.${value.key}` }, body });
    if (!edit && once.answered(result)) return errors("maybeSavedSafe");
    if (!result.ok) return result.error;
    done(t(edit ? "recorded.expenseUpdated" : "recorded.expense", { amount: money(value.amountCents) })); return null;
  }
  async function voidExpense(row: MoneyTransaction): Promise<FormResult> {
    const result = await request(`${api}/${projectId}/budget/expenses/${row.id}`, { method: "DELETE", body: { version: row.version } });
    if (!result.ok) return result.error;
    done(t("recorded.voided"), true); return null;
  }
  async function savePlan(values: Map<BudgetCategory, string>): Promise<FormResult> {
    const set = [...values].map(([category, plannedCents]) => ({ category, plannedCents, version: lineOf.get(category)?.version ?? null }));
    const remove = view.lines.filter((line) => !values.has(line.category)).map((line) => ({ category: line.category, version: line.version }));
    const result = await request(`${api}/${projectId}/budget/plan`, { method: "PUT", body: { set, remove } });
    if (!result.ok) return result.error;
    done(t("recorded.plan")); return null;
  }
  const sheetTitle = !sheet ? "" : sheet.kind === "gift" ? t("giftTitle") : sheet.kind === "expense" ? t(sheet.edit ? "editExpenseTitle" : "expenseTitle")
    : sheet.kind === "detail" ? t(sheet.row.kind === "expense" ? "detail.expense" : "detail.gift") : sheet.kind === "void" ? t("void.title") : sheet.kind === "plan" ? t("plan.title")
      : sheet.kind === "record" ? t("record.title") : sheet.kind === "info" ? t("info.title") : sheet.kind === "voided" ? t("info.voidedTitle") : t("menu.title");
  const otherView = () => { setSheet(null); changeTab(budgetTab ? "finance" : "budget"); };
  const recordable = manage && view.currency !== null;

  return <div ref={mainRef} tabIndex={-1} className="mx-auto min-h-[60dvh] outline-none w-full max-w-[560px] bg-[var(--money-page)] pb-4 text-sm text-[var(--money-text)] lg:max-w-none lg:bg-transparent" data-money-screen="">
    <style>{moneyStyles}</style>
    <header className="flex flex-wrap items-center gap-2.5 pb-3 max-lg:hidden">
      <h1 className="min-w-0 flex-1 basis-80 text-page-title font-semibold tracking-tight break-words">{budgetTab ? t("title.budget") : project?.name ?? t("title.finance")}</h1>
      <button type="button" className={link} onClick={() => setSheet({ kind: "info" })}>{currency ? figures.map((of) => of.currency).join(t("symbols.dot")) + t("symbols.dot") : ""}{t("howTotalsWork")}</button>
      {recordable && <div className="flex gap-2" data-money-footer="">
        <Button type="button" onClick={() => setSheet({ kind: "gift" })}><Plus aria-hidden="true" className="size-4" />{t("recordGift")}</Button>
        <Button type="button" variant="outline" onClick={() => setSheet({ kind: "expense" })}><Plus aria-hidden="true" className="size-4" />{t("recordExpense")}</Button>
      </div>}
      {canExport && <Button type="button" variant="outline" size="icon" aria-label={t("more")} onClick={() => setSheet({ kind: "more" })}><Ellipsis aria-hidden="true" className="size-5" /></Button>}
    </header>
    <main>
      <Tabs value={tab} onValueChange={(value) => changeTab(value as "finance" | "budget")} className="gap-0">
        <div className="mb-4 flex items-center gap-2 max-lg:hidden">
          <TabsList aria-label={t("tabs")} className="justify-start">
            {(["finance", "budget"] as const).map((value) => <TabsTrigger key={value} value={value}>{t(`title.${value}`)}</TabsTrigger>)}
          </TabsList>
        </div>
        {(["finance", "budget"] as const).map((value) => <TabsContent key={value} value={value} className="outline-none">
      {project ? <div className="lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="min-w-0">
        <div className="flex items-center justify-between max-lg:-mt-0.5 lg:h-11">
          <label htmlFor="money-project" className="block text-sm font-medium">{t("project")}</label>
          <div className="-my-3 flex items-center lg:hidden">
            {recordable && <button type="button" aria-label={t("record.title")} className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--money-muted)]" onClick={() => setSheet({ kind: "record" })}><Plus aria-hidden="true" className="size-5" /></button>}
            <button type="button" aria-label={t("more")} className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--money-muted)]" onClick={() => setSheet({ kind: "more" })}><Ellipsis aria-hidden="true" className="size-5" /></button>
          </div>
        </div>
        <Select value={projectId} onValueChange={changeProject}>
          <SelectTrigger id="money-project" className="mt-[5px] min-h-11 w-full rounded-xl border-[var(--money-input)] bg-[var(--money-card)] px-3 text-base font-semibold *:data-[slot=select-value]:block *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:truncate"><SelectValue /></SelectTrigger>
          <SelectContent>{projects.map((entry) => <SelectItem key={entry.id} value={entry.id} className="min-h-11">{entry.name}</SelectItem>)}</SelectContent>
        </Select>
        <div role="status" className="my-1.5 text-[13px] text-[var(--money-green)]">{state === "error" ? <span className="text-[var(--money-red)]">{t("loadFailed")} <button type="button" className="underline" onClick={() => void load(projectId)}>{t("retry")}</button></span> : message}</div>

        <section className={card} aria-busy={state === "loading"} data-money-summary="">
          <div className="grid grid-cols-2">
            {stats.map(([label, values], index) => <div key={label} className={cn("min-w-0 px-3.5 py-[13px]", index % 2 === 0 && "border-r border-[var(--money-soft)]", index < 2 && "border-b border-[var(--money-soft)]")}>
              <small className="block text-xs text-[var(--money-muted)]">{label}</small>
              <b data-money-stat={index} className="block text-[clamp(17px,5vw,23px)] font-bold tracking-[-0.04em] [overflow-wrap:anywhere]">
                {values.map((value) => <span key={value.currency} className={cn("block", value.tone)}>{value.text}</span>)}
              </b>
            </div>)}
          </div>
          <div className="border-t border-[var(--money-soft)] p-[15px]">
            {raised !== null && <div className="flex items-center gap-2.5"><h2 className="flex-1 text-[15px] font-semibold">{t("netFunds")}</h2>
              <b className="text-end">{figures.map((of) => { const net = netFunds(of.raisedCents ?? "0", of.spentCents); return <span key={of.currency} className={cn("block", BigInt(net) < 0n ? "text-[var(--money-red)]" : "text-[var(--money-green)]")}>{money(net, of.currency)}</span>; })}</b></div>}
            <Bar spent={figures[0]!.spentCents} planned={figures[0]!.plannedCents} />
            <small className="block text-xs text-[var(--money-muted)]">{percent === null ? t("noPlan") : t("percentSpent", { percent: format.number(percent, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })}</small>
            {view.setup?.goalCents && <small className="block pt-1 text-xs text-[var(--money-muted)]" data-setup-goal="">{t("setupGoal", { amount: money(view.setup.goalCents) })}</small>}
          </div>
        </section>

        </div>
        <div className="min-w-0">
        {budgetTab && <>
          <div className="flex items-center gap-2.5 lg:h-11"><h2 className="flex-1 text-[15px] font-semibold">{t("budgetByCategory")}</h2>
            {recordable && <button type="button" className={link} onClick={() => setSheet({ kind: "plan" })}>{t("editPlan")}</button>}</div>
          <div className={cn(card, "p-[15px]")}>
            {estimate && <div className="mb-[13px] flex items-center gap-2.5 last:mb-0" data-setup-estimate=""><b className="flex-1 font-bold">{t("setupEstimate")}</b><small className="text-xs text-[var(--money-muted)]">{money(estimate)}</small></div>}
            {categories.length ? categories.map((entry) => { const over = overBy(entry.spentCents, entry.plannedCents); return <div key={entry.category} className="mb-[13px] last:mb-0">
              <div className="flex items-center gap-2.5"><b className="flex-1 font-bold">{t(`categories.${entry.category}`)}</b><small className="text-xs text-[var(--money-muted)]">{money(entry.spentCents)}{t("symbols.slash")}{money(entry.plannedCents)}</small></div>
              <Bar spent={entry.spentCents} planned={entry.plannedCents} />
              {over && <small className="block text-xs text-[var(--money-red)]">{t("overBy", { amount: money(over) })}</small>}
            </div>; }) : !estimate && <p className="text-[var(--money-muted)]">{t("noCategories")}</p>}
          </div>
        </>}

        {manage ? <>
          <div className={cn("flex items-center gap-2.5", !budgetTab && "lg:h-11")}><h2 ref={transactionsHeading} tabIndex={-1} className="flex-1 text-[15px] font-semibold outline-none">{t("transactions")}</h2>
            <button type="button" className={link} onClick={otherView}>{budgetTab ? t("viewFinance") : t("viewBudget")}</button></div>
          <ChipRow label={t("filters.label")} labelHidden className="mx-0 my-2.5 px-0" chips={moneyFilters.map((value) => ({ id: value, label: t(`filters.${value}`), active: filter === value, onSelect: () => setFilter(value) }))} />
          <div className={card} data-money-list="">
            {rows.length ? rows.map((row) => { const gain = isIncome(row) && BigInt(row.amountCents) > 0n, tone = gain ? "text-[var(--money-green)]" : "text-[var(--money-red)]";
              return <button key={row.id} type="button" onClick={() => setSheet({ kind: "detail", row })}
                className="flex min-h-11 w-full items-center gap-2.5 border-0 border-t border-[var(--money-soft)] bg-transparent px-3 py-3.5 text-start first:border-t-0">
                <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-[13px] text-[19px]", gain ? "bg-[var(--money-green-bg)]" : "bg-[var(--money-red-bg)]", tone)}>{gain ? t("symbols.plus") : t("symbols.minus")}</span>
                <span className="min-w-0 flex-1"><strong className="block truncate font-bold"><span className="sr-only">{t(`kinds.${row.kind}`)}{t("symbols.dot")}</span>{row.name || (row.kind === "expense" ? t(`categories.${row.detail}`) : t("anonymous"))}</strong>
                  <small className="block text-xs text-[var(--money-muted)]">{row.kind === "expense" ? t(`categories.${row.detail}`) : row.detail || t("symbols.empty")}{t("symbols.dot")}{format.dateTime(printableDay(dayDate(row.date)), { timeZone: "UTC", month: "2-digit", day: "2-digit" })}</small></span>
                <b className={cn("font-bold", tone)}>{gain ? t("symbols.moneyIn") : ""}{money(row.amountCents, row.currency)}</b>
              </button>; }) : <div className="p-[15px]">{t("noTransactions")}</div>}
          </div>
        </> : <p className="my-3 text-xs text-[var(--money-muted)]">{t("restricted")}</p>}
        </div>
      </div> : <EmptyState illustration="emptyGiving" title={t("noProjectsTitle")} description={t("noProjects")} headingLevel={2}
        action={canCreate ? <Button asChild className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/new`}>{t("newProject")}</Link></Button> : undefined} />}
        </TabsContent>)}
      </Tabs>
    </main>

    {sheet && <MoneySheet busy={saving} open onCloseAutoFocus={returnFocus} onOpenChange={(open) => { if (!open) { setSheet(null); once.closed(() => void load(projectId)); } }} title={sheetTitle} backLabel={sheet.kind === "detail" ? t("detail.back") : undefined}>
      {sheet.kind === "gift" && <MoneyForm mode="gift" currency={currency} projectName={project?.name ?? ""} raisedCents={raised ?? "0"} remainingCents={remaining} today={today} onSubmit={(value) => track(recordGift(value))} />}
      {sheet.kind === "expense" && <MoneyForm mode="expense" currency={currency} projectName={project?.name ?? ""} raisedCents={raised ?? "0"} remainingCents={remaining} today={today} expense={sheet.edit}
        onSubmit={(value) => track(recordExpense(value, sheet.edit))} />}
      {sheet.kind === "detail" && <TransactionDetail row={sheet.row} projectName={project?.name ?? ""} editable={sheet.row.currency === currency} other={budgetTab ? t("detail.openFinance") : t("detail.openBudget")}
        onEdit={() => setSheet({ kind: "expense", edit: sheet.row })} onVoid={() => setSheet({ kind: "void", row: sheet.row })} onOther={otherView} />}
      {sheet.kind === "void" && <div>
        <p>{t("void.body", { amount: money(sheet.row.amountCents.replace("-", ""), sheet.row.currency) })}</p>
        <VoidActions onConfirm={() => track(voidExpense(sheet.row))} onCancel={() => setSheet({ kind: "detail", row: sheet.row })} />
      </div>}
      {sheet.kind === "plan" && <PlanForm currency={currency} planned={new Map(view.lines.map((line) => [line.category, line]))} onSubmit={(values) => track(savePlan(values))} />}
      {sheet.kind === "info" && <div>
        <p>{currency ? t("info.intro", { currency }) : t("info.introPlain")}</p>
        <Line label={t("info.net")} value={t("info.netValue")} /><Line label={t("info.remaining")} value={t("info.remainingValue")} />
        <p className="mt-3">{t("info.note")}</p>
        {manage && <Button type="button" variant="outline" className={sheetButton} onClick={() => setSheet({ kind: "voided" })}>{t("info.voidedButton")}</Button>}
      </div>}
      {sheet.kind === "voided" && (voided.length ? voided.map((row) => <Line key={row.id} label={row.name || t(`categories.${row.detail}`)} value={money(row.amountCents, row.currency)} />) : <p>{t("info.none")}</p>)}
      {sheet.kind === "record" && !recordable && <div className="space-y-2">
        <p>{t("noProjects")}</p>
        {canCreate && <Button asChild className={cn(sheetButton, "bg-[var(--money-blue)] text-[var(--money-on-blue)] hover:bg-[var(--money-blue)]/90")}><Link href={`/workspaces/${tenantId}/campaigns/new`}>{t("newProject")}</Link></Button>}
      </div>}
      {sheet.kind === "record" && recordable && <div className="space-y-2">
        <Button type="button" className={cn(sheetButton, "bg-[var(--money-blue)] text-[var(--money-on-blue)] hover:bg-[var(--money-blue)]/90")} onClick={() => setSheet({ kind: "gift" })}><Plus aria-hidden="true" className="size-4" />{t("recordGift")}</Button>
        <Button type="button" variant="outline" className={sheetButton} onClick={() => setSheet({ kind: "expense" })}><Plus aria-hidden="true" className="size-4" />{t("recordExpense")}</Button>
      </div>}
      {sheet.kind === "more" && <div className="space-y-2">
        {recordable && <>
          <Button type="button" variant="outline" className={sheetButton} onClick={() => setSheet({ kind: "gift" })}>{t("recordGift")}</Button>
          <Button type="button" variant="outline" className={sheetButton} onClick={() => setSheet({ kind: "expense" })}>{t("recordExpense")}</Button>
        </>}
        <Button type="button" variant="outline" className={sheetButton} onClick={() => setSheet({ kind: "info" })}>{t("howTotalsWork")}</Button>
        {canExport && <Button asChild variant="outline" className={sheetButton}><a href={`/api/workspaces/${tenantId}/giving/ledger/export`} download onClick={downloadOnClick}><Download aria-hidden="true" />{t("menu.export")}</a></Button>}
        {canExport && <Button asChild variant="outline" className={sheetButton}><Link href={`/workspaces/${tenantId}/giving/ledger?view=all`}>{t("menu.ledger")}</Link></Button>}
      </div>}
    </MoneySheet>}
  </div>;
}

function VoidActions({ onConfirm, onCancel }: { onConfirm: () => Promise<FormResult>; onCancel: () => void }) {
  const t = useTranslations("Money"), [busy, setBusy] = useState(false), [error, setError] = useState("");
  return <>
    {error && <p role="alert" className="mt-2 text-xs text-[var(--money-red)]">{error}</p>}
    <Button type="button" disabled={busy} className={cn(sheetButton, "bg-[var(--money-red)] text-[var(--money-on-blue)] hover:bg-[var(--money-red)]/90")}
      onClick={() => { setBusy(true); void onConfirm().then((failed) => { setBusy(false); if (failed) setError(failed); }); }}>{busy ? t("saving") : t("void.confirm")}</Button>
    <Button type="button" variant="outline" className={sheetButton} onClick={onCancel}>{t("void.cancel")}</Button>
  </>;
}

/** Keeps the address in step with the view (Finance is the page, Project budget is its /budget page) so the shell's page menu follows; a convenience only. */
function syncUrl(tab: string, project: string) {
  try {
    const url = new URL(window.location.href), base = url.pathname.replace(/\/budget\/?$/, "").replace(/\/$/, "");
    url.pathname = tab === "budget" ? `${base}/budget` : base;
    url.search = ""; url.searchParams.set("project", project);
    window.history.replaceState(mergedHistoryState(window.history.state), "", url);
  } catch { /* the URL is a convenience only */ }
}
