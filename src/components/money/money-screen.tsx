"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Download, Ellipsis, Plus } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { cn } from "@/lib/utils";
import type { BudgetCategory, CampaignBudgetView } from "@/lib/campaign-budget";
import { dayDate } from "@/lib/ministry-ledger";
import { wholeMoney } from "@/lib/money-screen";
import {
  barFill, isIncome, moneyFilters, netFunds, overBy, percentSpent, shownCategories, visibleTransactions, voidedTransactions,
  type MoneyFilter, type MoneyTransaction,
} from "@/lib/money-screen";
import { moneyStyles } from "./money-styles";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Line, MoneyForm, MoneySheet, PlanForm, TransactionDetail, sheetButton, type FormResult } from "./money-sheets";

export type MoneyProject = { id: string; name: string };
export type MoneyData = { view: CampaignBudgetView; transactions: MoneyTransaction[] | null };
type Sheet = { kind: "gift" } | { kind: "expense"; edit?: MoneyTransaction } | { kind: "detail"; row: MoneyTransaction } | { kind: "void"; row: MoneyTransaction }
  | { kind: "record" } | { kind: "plan" } | { kind: "info" } | { kind: "voided" } | { kind: "more" };

const link = "min-h-11 border-0 bg-transparent px-1 text-[13px] font-semibold text-[var(--money-link)]";
const card = "my-3 overflow-hidden rounded-[17px] border border-[var(--money-line)] bg-[var(--money-card)]";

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
export function MoneyScreen({ tenantId, projects, initialId, initialData, initialTab, initial: avatarInitial, today, canExport, canCreate, initialRecord, deferToPhone = false }: {
  tenantId: string; projects: MoneyProject[]; initialId: string; initialData: MoneyData; initialTab: "finance" | "budget"; initial: string; today: string; canExport: boolean; /** campaigns:write: without it no "New project" is offered. */ canCreate: boolean; initialRecord: "gift" | "expense" | null;
  /** Finance's entry on a phone is another screen: it answers the phone create menu there, not this one. */
  deferToPhone?: boolean;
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
  // The + in the top row (and the create intent "expense") opens a small sheet: Record gift first, Record expense second. The shell's floating + is hidden here (moneyStyles).
  useCreateIntent("expense", () => setSheet({ kind: "record" }), canExport && !(deferToPhone && typeof window !== "undefined" && window.matchMedia("(max-width: 1023.98px)").matches));
  const { view, transactions } = data, currency = view.currency, manage = view.manage && transactions !== null;
  const project = projects.find((entry) => entry.id === projectId) ?? projects[0];
  const money = (cents: string) => wholeMoney(cents, currency, locale);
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
  const changeProject = (id: string) => { setProjectId(id); setFilter("all"); setMessage(""); void load(id); syncUrl(tab, id); };
  const changeTab = (next: "finance" | "budget") => { setTab(next); setFilter("all"); setMessage(""); syncUrl(next, projectId); window.scrollTo(0, 0); };
  const done = (text: string, removed = false) => { if (removed) opener.current = null; setSheet(null); setMessage(text); void load(projectId); window.scrollTo(0, 0); };

  const raised = view.raisedCents, spent = view.totals.spentCents, planned = view.totals.plannedCents, remaining = view.totals.remainingCents;
  const percent = percentSpent(spent, planned);
  const rows = useMemo(() => visibleTransactions(transactions ?? [], filter), [transactions, filter]);
  const voided = useMemo(() => voidedTransactions(transactions ?? []), [transactions]);
  const stats: [string, string, string][] = [
    [t("fundsRaised"), raised === null ? t("symbols.empty") : money(raised), "text-[var(--money-green)]"], [t("expenses"), money(spent), ""],
    [t("plannedBudget"), money(planned), ""], [t("budgetRemaining"), money(remaining), BigInt(remaining) < 0n ? "text-[var(--money-red)]" : ""],
  ];
  const categories = shownCategories(view.categories);
  const lineOf = new Map(view.lines.map((line) => [line.category, line]));

  // While a save runs the sheet cannot be dismissed.
  const [saving, setSaving] = useState(false);
  async function track(save: Promise<FormResult>) {
    setSaving(true);
    try { return await save; } finally { setSaving(false); }
  }
  async function recordGift(value: { amountCents: string; name: string; kind: string; date: string; key: string }): Promise<FormResult> {
    const result = await request(`/api/workspaces/${tenantId}/giving/gifts`, { method: "POST", headers: { "Idempotency-Key": `money.${value.key}` },
      body: { amountCents: value.amountCents, giftDate: value.date, supporterName: value.name || undefined, methodLabel: t(`methods.${value.kind}`), currency: view.currency, campaignId: projectId, confirmed: true } });
    if (!result.ok) return result.error;
    done(t("recorded.gift", { amount: money(value.amountCents) })); return null;
  }
  async function recordExpense(value: { amountCents: string; name: string; kind: string; date: string }, edit?: MoneyTransaction): Promise<FormResult> {
    const body = { amountCents: value.amountCents, spentOn: value.date, category: value.kind, description: value.name };
    const result = edit ? await request(`${api}/${projectId}/budget/expenses/${edit.id}`, { method: "PATCH", body: { ...body, version: edit.version } })
      : await request(`${api}/${projectId}/budget/expenses`, { method: "POST", body });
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

  return <div ref={mainRef} tabIndex={-1} className="mx-auto min-h-[60dvh] outline-none w-full max-w-[560px] bg-[var(--money-page)] pb-4 text-sm text-[var(--money-text)] lg:pb-28" data-money-screen="">
    <style>{moneyStyles}</style>
    <header className="flex items-center gap-2.5 border-b border-[var(--money-line)] bg-[var(--money-card)] px-4 py-3 max-lg:hidden">
      <span aria-hidden="true" className="max-lg:hidden grid size-9 place-items-center rounded-full bg-[var(--money-avatar-bg)] text-xs font-semibold text-[var(--money-avatar)]">{avatarInitial}</span>
      <h1 className="min-w-0 flex-1 truncate text-[19px] font-semibold tracking-[-0.04em]">{budgetTab ? t("title.budget") : t("title.finance")}</h1>
      <button type="button" className={link} onClick={() => setSheet({ kind: "info" })}>{currency ? currency + t("symbols.dot") : ""}{t("howTotalsWork")}</button>
      {canExport && <button type="button" aria-label={t("more")} className="grid size-11 place-items-center rounded-xl text-[var(--money-muted)]" onClick={() => setSheet({ kind: "more" })}><Ellipsis aria-hidden="true" className="size-5" /></button>}
    </header>
    <main className="px-[15px] max-lg:px-0">
      <Tabs value={tab} onValueChange={(value) => changeTab(value as "finance" | "budget")} className="gap-0">
        <div className="mb-[15px] flex items-center gap-2 border-b border-[var(--money-line)] max-lg:hidden">
          <TabsList variant="line" aria-label={t("tabs")} className="h-11 min-w-0 flex-1 justify-start gap-5 overflow-auto rounded-none bg-transparent p-0 max-lg:group-data-[orientation=horizontal]/tabs:my-0 max-lg:group-data-[orientation=horizontal]/tabs:h-11 max-lg:group-data-[orientation=horizontal]/tabs:py-0 max-lg:group-data-[orientation=horizontal]/tabs:rounded-none">
            {(["finance", "budget"] as const).map((value) => <TabsTrigger key={value} value={value} className="group-data-[orientation=horizontal]/tabs:h-11 text-[13px] font-semibold text-[var(--money-muted)] data-[state=active]:text-[var(--money-text)] max-lg:group-data-[orientation=horizontal]/tabs:my-0 max-lg:group-data-[orientation=horizontal]/tabs:py-0">{t(`title.${value}`)}</TabsTrigger>)}
          </TabsList>
        </div>
        {(["finance", "budget"] as const).map((value) => <TabsContent key={value} value={value} className="outline-none">
      {project ? <>
        <div className="flex items-center justify-between max-lg:-mt-0.5">
          <label htmlFor="money-project" className="block text-xs uppercase text-[var(--money-muted)]">{t("project")}</label>
          <div className="-my-3 flex items-center lg:hidden">
            {recordable && <button type="button" aria-label={t("record.title")} className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--money-muted)]" onClick={() => setSheet({ kind: "record" })}><Plus aria-hidden="true" className="size-5" /></button>}
            <button type="button" aria-label={t("more")} className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--money-muted)]" onClick={() => setSheet({ kind: "more" })}><Ellipsis aria-hidden="true" className="size-5" /></button>
          </div>
        </div>
        <select id="money-project" className="mt-[5px] min-h-11 w-full rounded-xl border border-[var(--money-input)] bg-[var(--money-card)] px-3 text-base font-semibold" value={projectId} onChange={(event) => changeProject(event.target.value)}>
          {projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <div role="status" className="my-1.5 text-[13px] text-[var(--money-green)]">{state === "error" ? <span className="text-[var(--money-red)]">{t("loadFailed")} <button type="button" className="underline" onClick={() => void load(projectId)}>{t("retry")}</button></span> : message}</div>

        <section className={card} aria-busy={state === "loading"} data-money-summary="">
          <div className="grid grid-cols-2">
            {stats.map(([label, value, tone], index) => <div key={label} className={cn("min-w-0 px-3.5 py-[13px]", index % 2 === 0 && "border-r border-[var(--money-soft)]", index < 2 && "border-b border-[var(--money-soft)]")}>
              <small className="block text-xs text-[var(--money-muted)]">{label}</small>
              <b data-money-stat={index} className={cn("text-[clamp(17px,5vw,23px)] font-bold tracking-[-0.04em] [overflow-wrap:anywhere]", tone)}>{value}</b>
            </div>)}
          </div>
          <div className="border-t border-[var(--money-soft)] p-[15px]">
            {raised !== null && <div className="flex items-center gap-2.5"><h2 className="flex-1 text-[15px] font-semibold">{t("netFunds")}</h2>
              <b className={BigInt(netFunds(raised, spent)) < 0n ? "text-[var(--money-red)]" : "text-[var(--money-green)]"}>{money(netFunds(raised, spent))}</b></div>}
            <Bar spent={spent} planned={planned} />
            <small className="block text-xs text-[var(--money-muted)]">{percent === null ? t("noPlan") : t("percentSpent", { percent: format.number(percent, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })}</small>
          </div>
        </section>

        {budgetTab && <>
          <div className="flex items-center gap-2.5"><h2 className="flex-1 text-[15px] font-semibold">{t("budgetByCategory")}</h2>
            {recordable && <button type="button" className={link} onClick={() => setSheet({ kind: "plan" })}>{t("editPlan")}</button>}</div>
          <div className={cn(card, "p-[15px]")}>
            {categories.length ? categories.map((entry) => { const over = overBy(entry.spentCents, entry.plannedCents); return <div key={entry.category} className="mb-[13px] last:mb-0">
              <div className="flex items-center gap-2.5"><b className="flex-1 font-bold">{t(`categories.${entry.category}`)}</b><small className="text-xs text-[var(--money-muted)]">{money(entry.spentCents)}{t("symbols.slash")}{money(entry.plannedCents)}</small></div>
              <Bar spent={entry.spentCents} planned={entry.plannedCents} />
              {over && <small className="block text-xs text-[var(--money-red)]">{t("overBy", { amount: money(over) })}</small>}
            </div>; }) : <p className="text-[var(--money-muted)]">{t("noCategories")}</p>}
          </div>
        </>}

        {manage ? <>
          <div className="flex items-center gap-2.5"><h2 ref={transactionsHeading} tabIndex={-1} className="flex-1 text-[15px] font-semibold outline-none">{t("transactions")}</h2>
            <button type="button" className={link} onClick={otherView}>{budgetTab ? t("viewFinance") : t("viewBudget")}</button></div>
          <div role="group" aria-label={t("filters.label")} className="my-2.5 flex gap-1.5">
            {moneyFilters.map((value) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
              className={cn("min-h-11 rounded-[18px] border-0 bg-transparent px-[13px] text-[13px] font-semibold text-[var(--money-muted)]", filter === value && "bg-[var(--money-chip)] text-[var(--money-text)]")}>{t(`filters.${value}`)}</button>)}
          </div>
          <div className={card} data-money-list="">
            {rows.length ? rows.map((row) => { const gain = isIncome(row) && BigInt(row.amountCents) > 0n, tone = gain ? "text-[var(--money-green)]" : "text-[var(--money-red)]";
              return <button key={row.id} type="button" onClick={() => setSheet({ kind: "detail", row })}
                className="flex min-h-11 w-full items-center gap-2.5 border-0 border-t border-[var(--money-soft)] bg-transparent px-3 py-3.5 text-start first:border-t-0">
                <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-[13px] text-[19px]", gain ? "bg-[var(--money-green-bg)]" : "bg-[var(--money-red-bg)]", tone)}>{gain ? t("symbols.plus") : t("symbols.minus")}</span>
                <span className="min-w-0 flex-1"><strong className="block truncate font-bold"><span className="sr-only">{t(`kinds.${row.kind}`)}{t("symbols.dot")}</span>{row.name || (row.kind === "expense" ? t(`categories.${row.detail}`) : t("anonymous"))}</strong>
                  <small className="block text-xs text-[var(--money-muted)]">{row.kind === "expense" ? t(`categories.${row.detail}`) : row.detail || t("symbols.empty")}{t("symbols.dot")}{format.dateTime(dayDate(row.date), { month: "2-digit", day: "2-digit" })}</small></span>
                <b className={cn("font-bold", tone)}>{gain ? t("symbols.moneyIn") : ""}{money(row.amountCents)}</b>
              </button>; }) : <div className="p-[15px]">{t("noTransactions")}</div>}
          </div>
        </> : <p className="my-3 text-xs text-[var(--money-muted)]">{t("restricted")}</p>}
      </> : <div className="space-y-3 py-6">
        <p className="text-[var(--money-muted)]">{t("noProjects")}</p>
        {canCreate && <Button asChild className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/new`}>{t("newProject")}</Link></Button>}
      </div>}
        </TabsContent>)}
      </Tabs>
    </main>

    {recordable && <div className="pointer-events-none sticky bottom-3 z-30 mt-4 flex justify-center max-lg:hidden">
      <div className="pointer-events-auto flex w-full max-w-[534px] gap-2.5 rounded-[30px] border border-[var(--money-line)] bg-[var(--money-pill)] p-[7px] shadow-[var(--money-shadow)] backdrop-blur-md" data-money-footer="">
        <Button type="button" onClick={() => setSheet({ kind: "gift" })} className="min-h-11 flex-1 rounded-3xl border border-[var(--money-blue)] bg-[var(--money-blue)] px-1 text-[13px] font-semibold text-[var(--money-on-blue)] hover:bg-[var(--money-blue)]/90"><Plus aria-hidden="true" className="size-4" />{t("recordGift")}</Button>
        <Button type="button" variant="outline" onClick={() => setSheet({ kind: "expense" })} className="min-h-11 flex-1 rounded-3xl border-[var(--money-input)] bg-[var(--money-card)] px-1 text-[13px] font-semibold"><Plus aria-hidden="true" className="size-4" />{t("recordExpense")}</Button>
      </div>
    </div>}

    {sheet && <MoneySheet busy={saving} open onCloseAutoFocus={returnFocus} onOpenChange={(open) => { if (!open) setSheet(null); }} title={sheetTitle}>
      {sheet.kind === "gift" && <MoneyForm mode="gift" currency={currency} projectName={project?.name ?? ""} raisedCents={raised ?? "0"} remainingCents={remaining} today={today} onSubmit={(value) => track(recordGift(value))} />}
      {sheet.kind === "expense" && <MoneyForm mode="expense" currency={currency} projectName={project?.name ?? ""} raisedCents={raised ?? "0"} remainingCents={remaining} today={today} expense={sheet.edit}
        onSubmit={(value) => track(recordExpense(value, sheet.edit))} />}
      {sheet.kind === "detail" && <TransactionDetail row={sheet.row} projectName={project?.name ?? ""} currency={currency} other={budgetTab ? t("detail.openFinance") : t("detail.openBudget")}
        onEdit={() => setSheet({ kind: "expense", edit: sheet.row })} onVoid={() => setSheet({ kind: "void", row: sheet.row })} onOther={otherView} />}
      {sheet.kind === "void" && <div>
        <p>{t("void.body", { amount: money(sheet.row.amountCents.replace("-", "")) })}</p>
        <VoidActions onConfirm={() => track(voidExpense(sheet.row))} onCancel={() => setSheet({ kind: "detail", row: sheet.row })} />
      </div>}
      {sheet.kind === "plan" && <PlanForm currency={currency} planned={new Map(view.lines.map((line) => [line.category, line]))} onSubmit={(values) => track(savePlan(values))} />}
      {sheet.kind === "info" && <div>
        <p>{currency ? t("info.intro", { currency }) : t("info.introPlain")}</p>
        <Line label={t("info.net")} value={t("info.netValue")} /><Line label={t("info.remaining")} value={t("info.remainingValue")} />
        <p className="mt-3">{t("info.note")}</p>
        {manage && <Button type="button" variant="outline" className={sheetButton} onClick={() => setSheet({ kind: "voided" })}>{t("info.voidedButton")}</Button>}
      </div>}
      {sheet.kind === "voided" && (voided.length ? voided.map((row) => <Line key={row.id} label={row.name || t(`categories.${row.detail}`)} value={money(row.amountCents)} />) : <p>{t("info.none")}</p>)}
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
        {canExport && <Button asChild variant="outline" className={sheetButton}><a href={`/api/workspaces/${tenantId}/giving/ledger/export`} download><Download aria-hidden="true" />{t("menu.export")}</a></Button>}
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
    window.history.replaceState(null, "", url);
  } catch { /* the URL is a convenience only */ }
}
