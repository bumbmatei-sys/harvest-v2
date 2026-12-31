"use client";
import { SignInAgainLine } from "@/components/sign-in-again";
import "@/components/docs/docs-prose.css";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useAutosave } from "@/components/builder/use-autosave";
import { DocEditorSurface, type SurfaceHandle } from "@/components/docs/doc-editor-surface";
import { FormSection } from "@/components/form-section";
import { StatusBadge } from "@/components/status-badge";
import { Stars } from "@/components/catalog/landing/landing-review-card";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { LookInsideSwitch } from "@/components/catalog/look-inside-switch";
import { halfRow, type SalesSaver } from "@/components/catalog/sales-saver";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { landingCurrencies, landingLimits, type LandingCurrency } from "@/lib/catalog-landing";
import { emptyContent, type DocContent } from "@/lib/docs";

export type SalesLanding = { version: number; subtitle: string; body: unknown; included: string[]; aboutHeading: string; aboutBody: string; aboutPhotoId: string | null; sampleFileIds?: string[]; sampleSourceId?: string | null;
  faq: { question: string; answer: string }[]; ctaQuote: string; ctaLabel: string; price: { cents: number; currency: LandingCurrency } | null;
  sale: { cents: number; startsAt: string; endsAt: string } | null };
export type SalesReview = { userId: string; name: string; rating: number; body: string; hidden: boolean; updatedAt: string };
const slashExclude = ["suggestSubpage", "suggestPage", "template", "mention", "toc", "stickyToc"];

/**
 * The "Sales page" step of the course and product editor: the landing's subtitle, long description (the native blog's block editor), what's included, about the
 * creator (heading, bio and a ready image from Files), questions, the final call to action, and the shown-only price with an optional sale. Saved on its own with
 * the landing's version, so it can change while the item is published. Owners and admins also hide or show reviews here (audited by the server).
 */
export function SalesPageEditor({ tenantId, itemId, saver, reviews: initialReviews, images, disabled, auto = false, live = false, pdfIds = [] }: { tenantId: string; itemId: string;
  /** Holds the words and saves them; it outlives this screen. */ saver: SalesSaver; /** The saved PDFs of the product, the first one first: "Look inside" is made from it. */ pdfIds?: string[];
  reviews: SalesReview[]; images: { id: string; name: string }[]; disabled: boolean;
  /** Phones: saves by itself in a drawer that already carries the title, and once more when the drawer closes. */ auto?: boolean;
  /** The item is published, so this page is public: nothing goes out by itself; changes wait on this device until "Publish changes". */ live?: boolean }) {
  const t = useTranslations("Catalog.editor.sales"), request = useRequest();
  const { fields, edits, saved, saving: busy, failure, older } = useSyncExternalStore(saver.subscribe, saver.state, saver.state);
  const { landing, price, currency, sale, starts, ends } = fields;
  const [reviews, setReviews] = useState(initialReviews), [error, setError] = useState(""), [done, setDone] = useState(-1);
  // Other words put on the screen: the text box reads its words only when it is made, so it is made again.
  const [revision, setRevision] = useState(0), [discarding, setDiscarding] = useState(false);
  const surface = useRef<SurfaceHandle | null>(null);
  const api = `/api/workspaces/${tenantId}/catalog/${itemId}/landing`;
  const set = <K extends keyof SalesLanding>(key: K, value: SalesLanding[K]) => saver.edit((now) => ({ ...now, landing: { ...now.landing, [key]: value } }));
  const field = (key: "price" | "sale" | "starts" | "ends", value: string) => saver.edit((now) => ({ ...now, [key]: value }));
  const dirty = edits !== saved;
  // A question and its answer are stored together: one without the other is only here.
  const incomplete = landing.faq.some(halfRow);
  async function save() {
    if (!await saver.save()) return;
    if (live) notify.success(t("published")); else setDone(saver.state().saved);
  }
  useAutosave({ value: edits, dirty, enabled: auto && !disabled && !busy, save: async () => { const stored = await saver.save(); if (stored) setDone(saver.state().saved); return stored; } });
  useEffect(() => saver.opened(), [saver]);
  // Closing the drawer before the pause has passed still saves.
  useEffect(() => () => { if (auto && !disabled && saver.dirty()) void saver.save(true); }, [auto, disabled, saver]);
  const problem = failure?.problem ?? (failure?.reason?.startsWith("sale_") ? failure.reason.slice(5) : "");
  const refused = !failure || problem ? "" : failure.reason === "photo" ? t("photoInvalid") : failure.reason === "sample" ? t("lookInsideFailed") : failure.reason === "body" ? t("bodyInvalid") : failure.error ?? "";
  const notice = done === edits && !dirty && !incomplete ? t("saved") : "";
  async function toggle(review: SalesReview) {
    setError("");
    const result = await request<{ hidden: boolean }>(`${api}/reviews/${encodeURIComponent(review.userId)}`, { method: "PUT", body: { hidden: !review.hidden } });
    if (!result.ok) { setError(result.error); return; }
    setReviews((current) => current.map((row) => row.userId === review.userId ? { ...row, hidden: result.data.hidden } : row));
  }
  // The server switches the pictures off when the file they were made from leaves the product.
  const stale = !!landing.sampleSourceId && !pdfIds.includes(landing.sampleSourceId), showing = !stale && (landing.sampleFileIds?.length ?? 0) > 0;
  const list = (key: "included", index: number, value: string) => set(key, landing[key].map((item, i) => (i === index ? value : item)));
  const faq = (index: number, patch: Partial<{ question: string; answer: string }>) => set("faq", landing.faq.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return <div className={cn("space-y-6", live && "[&_input]:scroll-mb-44 [&_textarea]:scroll-mb-44 [&_.ProseMirror]:scroll-mb-44")} data-slot="sales-page-editor">
    <SignInAgainLine>{(error || refused) && <Alert variant="destructive" role="alert"><AlertDescription>{error || refused}</AlertDescription></Alert>}</SignInAgainLine>
    {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
    {older && <Alert><AlertDescription className="flex flex-wrap items-center gap-3"><span>{t("older")}</span>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => { saver.showOlder(); setRevision((at) => at + 1); }}>{t("showMine")}</Button>
      <Button type="button" variant="ghost" className="min-h-11" onClick={saver.forgetOlder}>{t("discard")}</Button></AlertDescription></Alert>}
    {/* The step's own heading already reads "Sales page". */}
    <FormSection title={<span className="sr-only">{t("title")}</span>}>
      <Field><FieldLabel htmlFor="sales-subtitle">{t("subtitle")}</FieldLabel>
        <Input id="sales-subtitle" className="min-h-11" maxLength={landingLimits.subtitle} value={landing.subtitle} disabled={disabled} onChange={(e) => set("subtitle", e.target.value)} /></Field>
      <div className="space-y-2">
        <p className="text-sm font-medium" id="sales-body-label">{t("body")}</p>
        <div className="rounded-md border">
          <DocEditorSurface key={revision} content={(landing.body as DocContent | null) ?? emptyContent()} readOnly={disabled} showToolbar={!disabled} handleRef={surface} label={t("body")}
            bodyClassName="w-full px-4 pb-4 [&_.docs-prose]:min-h-24! [&>div]:mt-2" slashExclude={slashExclude} mentions={false}
            onChange={(read) => set("body", read())} onNewPage={() => {}} onInsert={() => {}} mentionSource={async () => []} onOutline={() => {}} onStats={() => {}} />
        </div>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("included")}</legend>
        <ol className="space-y-2">{landing.included.map((item, index) => <li key={index} className="flex items-center gap-2">
          <Input className="min-h-11" aria-label={t("includedItem", { number: index + 1 })} maxLength={landingLimits.includedItem} value={item} disabled={disabled} onChange={(e) => list("included", index, e.target.value)} />
          <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" disabled={disabled} aria-label={t("removeItem", { number: index + 1 })}
            onClick={() => set("included", landing.included.filter((_, i) => i !== index))}><Trash2 aria-hidden="true" /></Button></li>)}</ol>
        <Button type="button" variant="outline" className="min-h-11" disabled={disabled || landing.included.length >= landingLimits.included} onClick={() => set("included", [...landing.included, ""])}>
          <Plus aria-hidden="true" />{t("addItem")}</Button>
      </fieldset>
    </FormSection>

    <FormSection title={t("aboutTitle")}>
      <Field><FieldLabel htmlFor="sales-about-heading">{t("aboutHeading")}</FieldLabel>
        <Input id="sales-about-heading" className="min-h-11" maxLength={landingLimits.aboutHeading} value={landing.aboutHeading} disabled={disabled} onChange={(e) => set("aboutHeading", e.target.value)} /></Field>
      <Field><FieldLabel htmlFor="sales-about-body">{t("aboutBody")}</FieldLabel>
        <Textarea id="sales-about-body" rows={4} maxLength={landingLimits.aboutBody} value={landing.aboutBody} disabled={disabled} onChange={(e) => set("aboutBody", e.target.value)} /></Field>
      <Field><FieldLabel htmlFor="sales-photo">{t("photo")}</FieldLabel>
        <NativeSelect id="sales-photo" className="min-h-11 w-full" value={landing.aboutPhotoId ?? ""} disabled={disabled} onChange={(e) => set("aboutPhotoId", e.target.value || null)} aria-describedby="sales-photo-hint">
          <NativeSelectOption value="">{t("noPhoto")}</NativeSelectOption>
          {images.map((image) => <NativeSelectOption key={image.id} value={image.id}>{image.name}</NativeSelectOption>)}
        </NativeSelect>
        <FieldDescription id="sales-photo-hint">{t("photoHint")}</FieldDescription></Field>
    </FormSection>

    {(pdfIds.length > 0 || showing || stale) && <LookInsideSwitch tenantId={tenantId} itemId={itemId} on={showing} changed={stale} disabled={disabled}
      onChange={(ids) => { saver.edit((now) => ({ ...now, landing: { ...now.landing, sampleFileIds: ids, sampleSourceId: ids.length ? pdfIds[0] ?? null : null } }), ids); if (!live) void save(); }} />}

    <FormSection title={t("faqTitle")}>
      <ol className="space-y-4">{landing.faq.map((row, index) => <li key={index} className="space-y-2 rounded-md border p-3">
        <div className="flex items-center gap-2">
          <Input className="min-h-11" aria-label={t("question", { number: index + 1 })} maxLength={landingLimits.question} value={row.question} disabled={disabled} onChange={(e) => faq(index, { question: e.target.value })} />
          <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" disabled={disabled} aria-label={t("removeQuestion", { number: index + 1 })}
            onClick={() => set("faq", landing.faq.filter((_, i) => i !== index))}><Trash2 aria-hidden="true" /></Button>
        </div>
        <Textarea rows={3} aria-label={t("answer", { number: index + 1 })} maxLength={landingLimits.answer} value={row.answer} disabled={disabled} onChange={(e) => faq(index, { answer: e.target.value })} />
        {halfRow(row) && <p role="status" className="text-sm text-muted-foreground">{t("faqHalf")}</p>}
      </li>)}</ol>
      <Button type="button" variant="outline" className="min-h-11" disabled={disabled || landing.faq.length >= landingLimits.faq} onClick={() => set("faq", [...landing.faq, { question: "", answer: "" }])}>
        <Plus aria-hidden="true" />{t("addQuestion")}</Button>
    </FormSection>

    <FormSection title={t("ctaTitle")}>
      <Field><FieldLabel htmlFor="sales-cta-quote">{t("ctaQuote")}</FieldLabel>
        <Textarea id="sales-cta-quote" rows={2} maxLength={landingLimits.ctaQuote} value={landing.ctaQuote} disabled={disabled} onChange={(e) => set("ctaQuote", e.target.value)} /></Field>
      <Field><FieldLabel htmlFor="sales-cta-label">{t("ctaLabel")}</FieldLabel>
        <Input id="sales-cta-label" className="min-h-11" maxLength={landingLimits.ctaLabel} value={landing.ctaLabel} disabled={disabled} onChange={(e) => set("ctaLabel", e.target.value)} /></Field>
    </FormSection>

    <FormSection title={t("priceTitle")}>
      <Alert><AlertDescription>{t("checkoutOff")}</AlertDescription></Alert>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field><FieldLabel htmlFor="sales-price">{t("price")}</FieldLabel>
          <Input id="sales-price" inputMode="decimal" className="min-h-11" value={price} disabled={disabled} aria-describedby="sales-price-free" onChange={(e) => field("price", e.target.value)} />
          <FieldDescription id="sales-price-free">{t("free")}</FieldDescription></Field>
        <Field><FieldLabel htmlFor="sales-currency">{t("currency")}</FieldLabel>
          <NativeSelect id="sales-currency" className="min-h-11 w-full" value={currency} disabled={disabled} onChange={(e) => saver.edit((now) => ({ ...now, currency: e.target.value as LandingCurrency }))}>
            {landingCurrencies.map((code) => <NativeSelectOption key={code} value={code}>{code}</NativeSelectOption>)}</NativeSelect></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field><FieldLabel htmlFor="sales-sale">{t("sale")}</FieldLabel>
          <Input id="sales-sale" inputMode="decimal" className="min-h-11" value={sale} disabled={disabled} aria-invalid={problem ? true : undefined} onChange={(e) => field("sale", e.target.value)} /></Field>
        <Field><FieldLabel htmlFor="sales-starts">{t("saleStarts")}</FieldLabel>
          <Input id="sales-starts" type="datetime-local" className="min-h-11" value={starts} disabled={disabled} onChange={(e) => field("starts", e.target.value)} /></Field>
        <Field><FieldLabel htmlFor="sales-ends">{t("saleEnds")}</FieldLabel>
          <Input id="sales-ends" type="datetime-local" className="min-h-11" value={ends} disabled={disabled} onChange={(e) => field("ends", e.target.value)} /></Field>
      </div>
      {problem && <FieldError>{t(`saleProblems.${problem as "amount"}`)}</FieldError>}
    </FormSection>

    {/* A live page: in reach wherever the long drawer is scrolled to. */}
    {!disabled && live && <div className="sticky bottom-0 z-10 space-y-2 rounded-2xl bg-card p-3 shadow-soft" data-sales-publish="">
      {/* With the keyboard up there is little room: the sentence gives way to what is being typed. */}
      <p className="text-sm text-muted-foreground [@media(max-height:560px)]:hidden">{t("liveNote")}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11 flex-1" disabled={busy || !dirty || incomplete} onClick={() => void save()}>{busy && <Spinner decorative size="sm" />}{busy ? t("saving") : t("publishChanges")}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy || !dirty} onClick={() => setDiscarding(true)}>{t("discard")}</Button>
      </div>
    </div>}
    <ConfirmDialog tone="destructive" open={discarding} onOpenChange={setDiscarding} title={t("discardTitle")} cancelLabel={t("keep")} confirmLabel={t("discard")}
      onConfirm={() => { setDiscarding(false); saver.discard(); setRevision((at) => at + 1); }} />
    {!disabled && !auto && !live && <Button type="button" className="min-h-11" disabled={busy} onClick={() => void save()}>{busy && <Spinner decorative size="sm" />}{busy ? t("saving") : t("save")}</Button>}

    <FormSection title={t("reviewsTitle")}>
      {reviews.length === 0 ? <p className="text-sm text-muted-foreground">{t("noReviews")}</p>
        : <ul className="divide-y rounded-lg border" aria-label={t("reviewsTitle")}>{reviews.map((review) => <li key={review.userId} className="flex flex-wrap items-start gap-3 p-3">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{review.name || t("learner")}
              <StatusBadge tone={review.hidden ? "warning" : "success"} label={t(review.hidden ? "hidden" : "visible")} /></p>
            <Stars value={review.rating} />
            {review.body && <p className="text-sm break-words whitespace-pre-line">{review.body}</p>}
          </div>
          {!disabled && <Button type="button" variant="outline" className="min-h-11" aria-label={t(review.hidden ? "showNamed" : "hideNamed", { name: review.name || t("learner") })}
            onClick={() => void toggle(review)}>{t(review.hidden ? "show" : "hide")}</Button>}
        </li>)}</ul>}
    </FormSection>
  </div>;
}
