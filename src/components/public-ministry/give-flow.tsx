"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Logo, PublicFrame } from "@/components/public-ministry/ministry-page";
import { WaysToGive } from "@/components/giving/ways-to-give";
import type { PublicMinistryModel } from "@/lib/public-ministry";
import type { PublicGiveData } from "@/server/public-give";
import { cn } from "@/lib/utils";

const presets = [25, 50, 100, 250] as const;
const segment = "min-h-11 flex-1 rounded-[11px] border border-transparent px-2 text-[13px] font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** The amount as shown: with the currency only when it is known from the ministry's own giving data (never assumed). */
function useMoney(currency: string | null) {
  const locale = useLocale();
  const plain = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  if (!currency) return { symbol: "", text: (value: number) => plain.format(value) };
  const money = new Intl.NumberFormat(locale, { style: "currency", currency });
  return { symbol: money.formatToParts(0).find((part) => part.type === "currency")?.value ?? currency, text: (value: number) => money.format(value) };
}

/**
 * The public Give flow in two steps: the amount (one time or monthly, a fund the owner published, "Where needed most" by default), then the ministry's own
 * ways to give. Nothing is collected, sent or stored here and no payment is taken: the visitor completes the gift through the ministry's details.
 */
export function GiveFlow({ model, give }: { model: PublicMinistryModel; give: PublicGiveData }) {
  const t = useTranslations("PublicGive");
  const [step, setStep] = useState<1 | 2>(1), [monthly, setMonthly] = useState(false), [amount, setAmount] = useState("50"), [fund, setFund] = useState(""), [error, setError] = useState("");
  const chosen = give.funds.find((f) => f.slug === fund) ?? null, currency = chosen?.currency ?? null, money = useMoney(currency);
  const value = Number(amount), valid = amount.trim() !== "" && Number.isFinite(value) && value >= 1 && /^\d+(\.\d{1,2})?$/.test(amount.trim());
  const total = valid ? (monthly ? t("perMonth", { amount: money.text(value) }) : money.text(value)) : "—";
  const base = `/l/${encodeURIComponent(model.handle)}`;
  // On every step change (forward or back) focus moves to the new step's heading, so a screen reader hears where it is.
  const heading = useRef<HTMLHeadingElement>(null), first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } heading.current?.focus(); }, [step]);
  const next = () => { if (!valid) { setError(t("amountError")); return; } setError(""); setStep(2); scrollTo(0, 0); };
  const pill = <>
    <div className="min-w-0 flex-1"><small className="block text-xs text-muted-foreground">{currency ? t("giftIn", { currency }) : t("giftAmount")}</small><b className="block text-[13px]" data-give-total>{total}</b></div>
    {step === 1 ? <button type="button" onClick={next} className="inline-flex min-h-11 min-w-[108px] items-center justify-center rounded-3xl bg-primary px-5 font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{t("continue")}</button>
      : <a href={base} className="inline-flex min-h-11 min-w-[108px] items-center justify-center rounded-3xl bg-primary px-5 font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{t("backToMinistry")}</a>}
  </>;
  return <PublicFrame title={t("title")} back={step === 2 ? () => setStep(1) : base} share={t("title")} shareUrl={`${model.shareUrl}/give`} handle={model.handle} pill={pill}>
    <main id="main-content">
      <div className="mt-3 mb-2.5 flex items-center gap-2.5"><Logo model={model} size="size-11 text-sm" /><div><small className="block text-xs text-muted-foreground">{t("givingTo")}</small><p className="text-[19px] font-bold tracking-[-.6px]">{model.name}</p></div></div>
      <section className="my-3 overflow-hidden rounded-[19px] border border-border bg-card p-4 sm:p-6">
        {step === 1 ? <>
          <h1 ref={heading} tabIndex={-1} className="font-bold text-[clamp(23px,5vw,32px)] leading-tight tracking-[-1px] outline-none">{t("chooseGift")}</h1>
          <small className="block text-xs text-muted-foreground">{t("stepAmount")}</small>
          <div role="group" aria-label={t("frequency")} className="my-3 flex gap-1 rounded-[14px] bg-muted p-1">
            {([false, true] as const).map((isMonthly) => <button key={String(isMonthly)} type="button" aria-pressed={monthly === isMonthly} onClick={() => setMonthly(isMonthly)}
              className={cn(segment, monthly === isMonthly && "border-border bg-card shadow-xs")}>{t(isMonthly ? "monthly" : "oneTime")}</button>)}
          </div>
          <div role="group" aria-label={t("amounts")} className="grid grid-cols-2 gap-[9px] sm:grid-cols-4">
            {presets.map((preset) => <button key={preset} type="button" aria-pressed={value === preset} onClick={() => { setAmount(String(preset)); setError(""); }}
              className={cn("min-h-11 rounded-xl border border-border bg-card font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", value === preset && "border-primary bg-selected text-primary")}>{money.text(preset)}</button>)}
          </div>
          <label htmlFor="give-amount" className="mt-4 mb-1.5 block text-[13px] font-semibold">{t("enterAmount")}</label>
          <div className="flex items-center gap-1.5 rounded-[14px] border border-border px-3.5 py-1.5 text-[25px] font-semibold">
            {money.symbol && <span aria-hidden="true">{money.symbol}</span>}
            <input id="give-amount" type="text" inputMode="decimal" autoComplete="off" value={amount} aria-invalid={error ? true : undefined} aria-describedby={error ? "give-error" : undefined}
              onChange={(e) => { setAmount(e.target.value); setError(""); }} className="min-h-11 w-full min-w-0 bg-transparent py-1.5 text-[26px] outline-none" />
            {currency && <small className="text-xs font-normal text-muted-foreground">{currency}</small>}
          </div>
          {error && <p id="give-error" role="alert" className="mt-2 text-[13px] text-destructive">{error}</p>}
          {give.funds.length > 0 && <>
            <label htmlFor="give-fund" className="mt-4 mb-1.5 block text-[13px] font-semibold">{t("directTo")}</label>
            <select id="give-fund" value={fund} onChange={(e) => setFund(e.target.value)} className="min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <option value="">{t("whereNeeded")}</option>{give.funds.map((f) => <option key={f.slug} value={f.slug}>{f.title}</option>)}
            </select>
            {chosen?.description && <p className="my-2.5 whitespace-pre-line text-muted-foreground">{chosen.description}</p>}
          </>}
          <small className="mt-3 block text-xs text-muted-foreground">{t(monthly ? "monthlyNote" : "oneTimeNote")}</small>
        </> : <>
          <h1 ref={heading} tabIndex={-1} className="font-bold text-[clamp(23px,5vw,32px)] leading-tight tracking-[-1px] outline-none">{t("waysTitle")}</h1>
          <small className="block text-xs text-muted-foreground">{t("stepWays")}</small>
          {give.methods.length > 0 ? <>
            <p className="my-2.5 text-muted-foreground">{t("waysIntro")}</p>
            {chosen && <p className="mb-3 text-[13px] font-semibold">{t("reference", { fund: chosen.title })}</p>}
            <WaysToGive methods={give.methods} title={t("giveVia")} ministryName={model.name} headingLevel={2} reportUrl={`${base}/report`} />
          </> : <p className="my-2.5 text-muted-foreground">{t("noWays")}</p>}
          <button type="button" onClick={() => setStep(1)} className="mt-2 inline-flex min-h-11 items-center text-[13px] font-semibold text-primary">{t("editGift")}</button>
        </>}
      </section>
    </main>
  </PublicFrame>;
}
