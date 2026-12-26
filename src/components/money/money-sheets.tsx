"use client";
import { useId, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PhoneDrawer } from "@/components/phone-drawer";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useFormLayout } from "@/hooks/use-form-layout";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { budgetCategories, type BudgetCategory } from "@/lib/campaign-budget";
import { centsText, parseCents } from "@/lib/fundraising";
import { giftMethods, wholeMoney, raisedAfterGift, remainingAfterExpense, type MoneyTransaction } from "@/lib/money-screen";
import { dayDate } from "@/lib/ministry-ledger";

/** The mockup's sheet: a bottom sheet on a phone, a dialog beside the desktop shell. With `backLabel` (gift and expense details) the phone shows a full-screen
 * detail view instead, with the curved header band and the round back button of the other detail pages. */
export function MoneySheet({ open, onOpenChange, title, children, onCloseAutoFocus, busy, backLabel }: { /** A save is running. */ busy?: boolean; open: boolean; onOpenChange: (open: boolean) => void; title: string; children: React.ReactNode; onCloseAutoFocus: (event: Event) => void; backLabel?: string }) {
  const phone = useFormLayout(open, useMediaQuery("(max-width: 1023.98px)"));
  if (phone && backLabel) return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="right" showCloseButton={false} aria-describedby={undefined} onCloseAutoFocus={onCloseAutoFocus} data-money-sheet=""
      className="bg-background w-full gap-0 sm:max-w-md [color:var(--money-text)]">
      <SheetTitle className="sr-only">{title}</SheetTitle>
      <div className="phone-header-curve relative z-10"><PhoneDetailHeader title={title} backLabel={backLabel} onBack={() => onOpenChange(false)} /></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4">{children}</div>
    </SheetContent>
  </Sheet>;
  if (phone) return <PhoneDrawer open={open} onOpenChange={onOpenChange} title={title} onCloseAutoFocus={onCloseAutoFocus} busy={busy} data-money-sheet="">{<div className="px-4 pb-6 pt-1 [&_[data-slot=native-select-wrapper]]:w-full">{children}</div>}</PhoneDrawer>;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent data-money-sheet="" onCloseAutoFocus={onCloseAutoFocus} className="max-h-[92dvh] max-w-[430px] [&_[data-slot=native-select-wrapper]]:w-full overflow-y-auto rounded-[22px] border-0 p-5 [background:var(--money-card)] [color:var(--money-text)]">
      <DialogHeader><DialogTitle className="text-xl tracking-tight">{title}</DialogTitle></DialogHeader>{children}
    </DialogContent>
  </Dialog>;
}

export const fieldClass = "h-11 w-full min-w-0 rounded-xl text-base";
export const sheetButton = "mt-3.5 min-h-11 w-full rounded-xl text-[13px] font-semibold";
const labelClass = "mb-1.5 mt-3.5 block text-[13px] font-semibold";

/** One row of a sheet's label and value list (the mockup's .line). */
export function Line({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-start justify-between gap-3 border-b border-[var(--money-soft)] py-3 [overflow-wrap:anywhere]"><small className="text-xs text-[var(--money-muted)]">{label}</small><b className="text-right font-bold">{value}</b></div>;
}

export type FormResult = string | null;

/** Record a gift, or record or edit an expense. The hint beneath follows the typed amount live. */
export function MoneyForm({ mode, currency, projectName, raisedCents, remainingCents, expense, onSubmit, today }: {
  mode: "gift" | "expense"; currency: string | null; projectName: string; raisedCents: string; remainingCents: string; expense?: MoneyTransaction; today: string;
  onSubmit: (value: { amountCents: string; name: string; kind: string; date: string; key: string }) => Promise<FormResult>;
}) {
  const t = useTranslations("Money"), locale = useLocale(), id = useId(), key = useRef(crypto.randomUUID());
  const gift = mode === "gift";
  const [amount, setAmount] = useState(expense ? centsText(expense.amountCents.replace("-", "")) : ""), [name, setName] = useState(expense?.name ?? "");
  const [kind, setKind] = useState(expense?.detail ?? (gift ? "bank_transfer" : "other")), [date, setDate] = useState(expense?.date ?? today);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const cents = parseCents(amount) ?? "0";
  const replacing = expense ? expense.amountCents.replace("-", "") : "0";
  const hint = gift ? t("raisedAfter", { amount: wholeMoney(raisedAfterGift(raisedCents, cents), currency, locale) })
    : t("remainingAfter", { amount: wholeMoney(remainingAfterExpense(remainingCents, cents, replacing), currency, locale) });
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = parseCents(amount);
    if (!parsed || (!gift && !name.trim())) { setError(gift ? t("errors.amount") : t("errors.amountDescription")); return; }
    setBusy(true); setError("");
    const failed = await onSubmit({ amountCents: parsed, name: name.trim(), kind, date, key: key.current });
    setBusy(false);
    if (failed) setError(failed);
  }
  return <form onSubmit={(event) => void submit(event)} noValidate>
    <label htmlFor={`${id}a`} className={labelClass}>{currency ? t("amount", { currency }) : t("amountPlain")}</label>
    <Input id={`${id}a`} className={cn(fieldClass, "text-[26px] font-semibold")} inputMode="decimal" placeholder={t("amountPlaceholder")} required autoComplete="off" value={amount} onChange={(event) => setAmount(event.target.value)} />
    <label htmlFor={`${id}p`} className={labelClass}>{t("project")}</label>
    <NativeSelect id={`${id}p`} className={fieldClass} disabled><NativeSelectOption>{projectName}</NativeSelectOption></NativeSelect>
    <label htmlFor={`${id}n`} className={labelClass}>{gift ? t("donor") : t("description")}</label>
    <Input id={`${id}n`} className={fieldClass} maxLength={gift ? 90 : 200} placeholder={gift ? t("anonymous") : t("descriptionPlaceholder")} value={name} onChange={(event) => setName(event.target.value)} />
    <label htmlFor={`${id}k`} className={labelClass}>{gift ? t("method") : t("category")}</label>
    <NativeSelect id={`${id}k`} className={fieldClass} value={kind} onChange={(event) => setKind(event.target.value)}>
      {gift ? giftMethods.map((value) => <NativeSelectOption key={value} value={value}>{t(`methods.${value}`)}</NativeSelectOption>) : budgetCategories.map((value) => <NativeSelectOption key={value} value={value}>{t(`categories.${value}`)}</NativeSelectOption>)}
    </NativeSelect>
    <label htmlFor={`${id}d`} className={labelClass}>{t("date")}</label>
    <Input id={`${id}d`} type="date" className={fieldClass} required value={date} onChange={(event) => setDate(event.target.value)} />
    <div className="my-3 rounded-xl bg-[var(--money-hint-bg)] p-3 text-[13px] text-[var(--money-hint)]" aria-live="polite" data-money-hint="">{hint}</div>
    {error && <p role="alert" className="text-xs text-[var(--money-red)]">{error}</p>}
    <Button type="submit" disabled={busy} className={cn(sheetButton, "mt-0")}>{busy ? t("saving") : expense ? t("saveChanges") : gift ? t("saveGift") : t("saveExpense")}</Button>
  </form>;
}

/** Edit budget plan: one amount per category; blank removes the line. */
export function PlanForm({ currency, planned, onSubmit }: { currency: string | null; planned: Map<BudgetCategory, { plannedCents: string; version: number }>; onSubmit: (values: Map<BudgetCategory, string>) => Promise<FormResult> }) {
  const t = useTranslations("Money"), id = useId();
  const [values, setValues] = useState(() => new Map(budgetCategories.map((category) => [category, planned.has(category) ? centsText(planned.get(category)!.plannedCents) : ""])));
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function save() {
    const parsed = new Map<BudgetCategory, string>();
    let total = 0n;
    for (const [category, text] of values) {
      if (!text.trim()) continue;
      const cents = /^0+(?:\.0{1,2})?$/.test(text.trim()) ? "0" : parseCents(text);
      if (cents === null) { setError(t("plan.error")); return; }
      total += BigInt(cents); parsed.set(category, cents);
    }
    if (total <= 0n) { setError(t("plan.error")); return; }
    setBusy(true); setError("");
    const failed = await onSubmit(parsed);
    setBusy(false);
    if (failed) setError(failed);
  }
  return <div data-discard-guard="">
    {budgetCategories.map((category) => <div key={category}>
      <label htmlFor={`${id}${category}`} className={labelClass}>{currency ? t("plan.field", { category: t(`categories.${category}`), currency }) : t("plan.fieldPlain", { category: t(`categories.${category}`) })}</label>
      <Input id={`${id}${category}`} className={fieldClass} inputMode="decimal" placeholder={t("amountPlaceholder")} autoComplete="off" value={values.get(category) ?? ""}
        onChange={(event) => setValues((current) => new Map(current).set(category, event.target.value))} />
    </div>)}
    {error && <p role="alert" className="mt-3 text-xs text-[var(--money-red)]">{error}</p>}
    <Button type="button" disabled={busy} onClick={() => void save()} className={sheetButton}>{busy ? t("saving") : t("plan.save")}</Button>
  </div>;
}

/** A gift or expense in full, with Edit and Void for expenses (owners and admins only reach it), and the other view's link. */
export function TransactionDetail({ row, projectName, editable, other, onEdit, onVoid, onOther }: {
  row: MoneyTransaction; projectName: string; /** An expense is edited only in the project's own currency; any can be voided. */ editable: boolean; other: string; onEdit: () => void; onVoid: () => void; onOther: () => void;
}) {
  const t = useTranslations("Money"), format = useFormatter(), locale = useLocale(), expense = row.kind === "expense";
  return <div>
    {row.reference && <Line label={t("detail.reference")} value={row.reference} />}
    <Line label={t("detail.project")} value={projectName} />
    <Line label={expense ? t("detail.description") : t("detail.donor")} value={row.name || (expense ? t("symbols.empty") : t("anonymous"))} />
    <Line label={t("detail.date")} value={format.dateTime(printableDay(dayDate(row.date)), { timeZone: "UTC", dateStyle: "long" })} />
    <Line label={expense ? t("detail.category") : t("detail.method")} value={(expense ? t(`categories.${row.detail}`) : row.detail) || t("symbols.empty")} />
    <Line label={t("detail.amount")} value={wholeMoney(row.amountCents, row.currency, locale)} />
    {expense && <>
      {editable && <Button type="button" variant="outline" className={sheetButton} onClick={onEdit}>{t("detail.edit")}</Button>}
      <Button type="button" variant="outline" className={cn(sheetButton, "text-[var(--money-red)]")} onClick={onVoid}>{t("detail.void")}</Button>
    </>}
    <Button type="button" className={sheetButton} onClick={onOther}>{other}</Button>
  </div>;
}
