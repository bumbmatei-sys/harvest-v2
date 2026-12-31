"use client";
import { SignInAgainLine } from "@/components/sign-in-again";
import "@/components/docs/docs-prose.css";
import { useEffect, useRef, useState } from "react";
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
import { LookInsideSwitch } from "@/components/catalog/look-inside-switch";
import { keepUnpublished, unpublished } from "@/components/catalog/unpublished-sales";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { centsToInput, landingCurrencies, landingLimits, saleProblem, toCents, type LandingCurrency } from "@/lib/catalog-landing";
import { emptyContent, type DocContent } from "@/lib/docs";

export type SalesLanding = { version: number; subtitle: string; body: unknown; included: string[]; aboutHeading: string; aboutBody: string; aboutPhotoId: string | null; sampleFileIds?: string[]; sampleSourceId?: string | null;
  faq: { question: string; answer: string }[]; ctaQuote: string; ctaLabel: string; price: { cents: number; currency: LandingCurrency } | null;
  sale: { cents: number; startsAt: string; endsAt: string } | null };
export type SalesReview = { userId: string; name: string; rating: number; body: string; hidden: boolean; updatedAt: string };
/** A question with no answer, or an answer with no question. */
const halfRow = (row: { question: string; answer: string }) => Boolean(row.question.trim()) !== Boolean(row.answer.trim());
/** Everything the screen holds, as typed. */
type Fields = { landing: SalesLanding; price: string; currency: LandingCurrency; sale: string; starts: string; ends: string };
const fieldsOf = (from: SalesLanding): Fields => ({ landing: from, price: centsToInput(from.price?.cents), currency: from.price?.currency ?? "USD", sale: centsToInput(from.sale?.cents),
  starts: localInput(from.sale?.startsAt), ends: localInput(from.sale?.endsAt) });
const slashExclude = ["suggestSubpage", "suggestPage", "template", "mention", "toc", "stickyToc"];
/** A datetime-local value (the owner's own time) as an instant, or null. */
const iso = (local: string) => { const ms = local ? Date.parse(local) : NaN; return Number.isNaN(ms) ? null : new Date(ms).toISOString(); };
const localInput = (value: string | null | undefined) => {
  if (!value) return "";
  const date = new Date(value), pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * The "Sales page" step of the course and product editor: the landing's subtitle, long description (the native blog's block editor), what's included, about the
 * creator (heading, bio and a ready image from Files), questions, the final call to action, and the shown-only price with an optional sale. Saved on its own with
 * the landing's version, so it can change while the item is published. Owners and admins also hide or show reviews here (audited by the server).
 */
export function SalesPageEditor({ tenantId, itemId, initial, reviews: initialReviews, images, disabled, auto = false, live = false, onSaved, onUnsaved, pdfIds = [] }: { tenantId: string; itemId: string; initial: SalesLanding; /** The saved PDFs of the product, the first one first: "Look inside" is made from it. */ pdfIds?: string[];
  reviews: SalesReview[]; images: { id: string; name: string }[]; disabled: boolean;
  /** Phones: saves by itself in a drawer that already carries the title, and once more when the drawer closes. */ auto?: boolean;
  /** The item is published, so this page is public: nothing goes out by itself; changes wait on this device until "Publish changes". */ live?: boolean; onSaved?: (landing: SalesLanding) => void; /** The last save did not go through and these words are only here. */ onUnsaved?: (lost: boolean) => void }) {
  const t = useTranslations("Catalog.editor.sales"), request = useRequest();
  // What is on the server, and what waits on this device for a live page. Words written on the page as it is now come straight back; older ones are offered.
  const stored = useRef(initial);
  const [waiting] = useState(() => (live && !disabled && typeof window !== "undefined" ? unpublished<Fields>(tenantId, itemId) : null));
  const restored = waiting && waiting.version === initial.version ? waiting.fields : null;
  const [older, setOlder] = useState(restored ? waiting?.older ?? null : waiting?.fields ?? null), [revision, setRevision] = useState(0), [onlyHere, setOnlyHere] = useState(false), [discarding, setDiscarding] = useState(false);
  const [start] = useState(() => restored ?? fieldsOf(initial));
  const [landing, setLanding] = useState<SalesLanding>(() => ({ ...initial, ...start.landing })), [reviews, setReviews] = useState(initialReviews);
  const [price, setPrice] = useState(start.price), [currency, setCurrency] = useState<LandingCurrency>(start.currency);
  const [sale, setSale] = useState(start.sale), [starts, setStarts] = useState(start.starts), [ends, setEnds] = useState(start.ends);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [problem, setProblem] = useState("");
  const surface = useRef<SurfaceHandle | null>(null), readBody = useRef<(() => DocContent) | null>(null);
  const api = `/api/workspaces/${tenantId}/catalog/${itemId}/landing`;
  const [edits, setEdits] = useState(restored ? 1 : 0), [savedEdits, setSavedEdits] = useState(0), count = useRef(restored ? 1 : 0);
  const edited = () => { setNotice(""); count.current += 1; setEdits(count.current); };
  // A use of the "Look inside" switch that is not saved yet. Nothing else sends the pictures, so other saves never depend on them.
  const picked = useRef<string[] | null>(null), kept = useRef({ ids: initial.sampleFileIds ?? [], source: initial.sampleSourceId ?? null });
  // Saves run one after another, each on the version the one before it got: the last words are never refused as older than the earlier ones.
  const version = useRef(initial.version), running = useRef<Promise<unknown>>(Promise.resolve());
  const set = <K extends keyof SalesLanding>(key: K, value: SalesLanding[K]) => { edited(); setLanding((current) => ({ ...current, [key]: value })); };

  function payload() {
    const priceCents = price.trim() ? toCents(price) : null, saleCents = sale.trim() ? toCents(sale) : null;
    if ((price.trim() && priceCents === null) || (sale.trim() && saleCents === null)) return { problem: "amount" as const };
    const priced = priceCents ? { cents: priceCents, currency } : null;
    const saleValue = saleCents ? { cents: saleCents, startsAt: iso(starts) ?? new Date().toISOString(), endsAt: iso(ends) ?? "" } : null;
    const issue = saleProblem({ price: priced, sale: saleValue }, Date.now());
    if (issue) return { problem: issue };
    const rest: SalesLanding = { ...landing };
    delete rest.sampleFileIds; delete rest.sampleSourceId;
    return { body: { ...rest, body: readBody.current ? readBody.current() : landing.body, price: priced, sale: saleValue,
      included: landing.included.map((item) => item.trim()).filter(Boolean), faq: landing.faq.filter((row) => row.question.trim() && row.answer.trim()) } };
  }
  function save(keepalive = false) {
    setError(""); setNotice(""); setProblem("");
    // Read now: by the time an earlier save has answered, the drawer and its text box may be gone.
    const next = payload(), at = count.current, sample = picked.current;
    if ("problem" in next && next.problem) { setProblem(next.problem); setFailed(true); return Promise.resolve(false); }
    setBusy(true);
    const done = running.current.then(() => store(next.body!, at, sample, keepalive));
    running.current = done.catch(() => undefined);
    return done;
  }
  async function store(body: SalesLanding, at: number, sample: string[] | null, keepalive: boolean) {
    const result = await request<{ version: number }>(api, { method: "PUT", body: { ...body, version: version.current, ...(sample ? { sampleFileIds: sample } : {}) }, keepalive });
    setBusy(false);
    if (!result.ok) {
      setFailed(true);
      const reason = String(result.details?.reason ?? "");
      if (reason.startsWith("sale_")) setProblem(reason.slice(5)); else if (reason === "photo") setError(t("photoInvalid")); else if (reason === "sample") {
        picked.current = null; setError(t("lookInsideFailed"));
        setLanding((current) => ({ ...current, sampleFileIds: kept.current.ids, sampleSourceId: kept.current.source }));
      } else if (reason === "body") setError(t("bodyInvalid")); else setError(result.error);
      return false;
    }
    version.current = result.data.version;
    stored.current = { ...body, version: result.data.version };
    setLanding((current) => ({ ...current, version: result.data.version })); setSavedEdits(at); setNotice(t("saved")); setFailed(false);
    if (sample) {
      kept.current = { ids: sample, source: sample.length ? pdfIds[0] ?? null : null };
      if (picked.current === sample) picked.current = null;
    }
    onSaved?.({ ...body, sampleFileIds: kept.current.ids, sampleSourceId: kept.current.source, version: result.data.version } as SalesLanding);
    return true;
  }
  const dirty = edits !== savedEdits;
  // A live page's changes are written down on the device with every one of them; published or discarded, they are forgotten.
  useEffect(() => {
    if (!live || disabled) return;
    // Words still on offer are never written over: beside newer ones, or alone under no page's version.
    if (!dirty) { keepUnpublished<Fields>(tenantId, itemId, older ? { version: -1, fields: older } : null); return; }
    const body = readBody.current ? readBody.current() : landing.body;
    setOnlyHere(!keepUnpublished<Fields>(tenantId, itemId, { version: version.current, fields: { landing: { ...landing, body }, price, currency, sale, starts, ends }, ...(older ? { older } : {}) }));
  }, [live, disabled, dirty, older, edits, landing, price, currency, sale, starts, ends, tenantId, itemId]);
  /** Puts other words on the screen; the text box reads its words only when it is made, so it is made again. */
  function show(fields: Fields, changed: boolean) {
    readBody.current = null;
    setLanding((current) => ({ ...current, ...fields.landing, version: current.version })); setPrice(fields.price); setCurrency(fields.currency); setSale(fields.sale); setStarts(fields.starts); setEnds(fields.ends);
    setRevision((at) => at + 1); setOlder(null); setProblem(""); setError(""); setNotice(""); setFailed(false);
    if (changed) edited(); else { picked.current = null; setSavedEdits(count.current); }
  }
  useAutosave({ value: edits, dirty, enabled: auto && !disabled && !busy, save: () => save() });
  // Closing the drawer before the pause has passed still saves.
  const last = useRef({ dirty: false, save });
  useEffect(() => { last.current = { dirty: auto && !disabled && !failed && edits !== savedEdits, save }; });
  useEffect(() => () => { if (last.current.dirty) void last.current.save(true); }, []);
  // A question and its answer are stored together: one without the other is only here.
  const incomplete = landing.faq.some(halfRow);
  // Closing the tab before the words are stored asks first. A live page's words wait on the device, so only those it could not keep ask.
  const unsent = !disabled && (busy || (live ? onlyHere && dirty : dirty || incomplete));
  useEffect(() => {
    if (!unsent) return;
    const ask = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", ask); return () => window.removeEventListener("beforeunload", ask);
  }, [unsent]);
  // What could not be saved: the drawer asks before it closes over it, and the screen behind does not read "Saved".
  const lost = live ? onlyHere && dirty : (failed && dirty) || incomplete;
  useEffect(() => { onUnsaved?.(lost); }, [lost, onUnsaved]);
  useEffect(() => () => onUnsaved?.(false), [onUnsaved]);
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

  return <div className="space-y-6" data-slot="sales-page-editor">
    <SignInAgainLine>{error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}</SignInAgainLine>
    {notice && !incomplete && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
    {older && <Alert><AlertDescription className="flex flex-wrap items-center gap-3"><span>{t("older")}</span>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => show(older, true)}>{t("showMine")}</Button>
      <Button type="button" variant="ghost" className="min-h-11" onClick={() => setOlder(null)}>{t("discard")}</Button></AlertDescription></Alert>}
    {/* The step's own heading already reads "Sales page". */}
    <FormSection title={<span className="sr-only">{t("title")}</span>}>
      <Field><FieldLabel htmlFor="sales-subtitle">{t("subtitle")}</FieldLabel>
        <Input id="sales-subtitle" className="min-h-11" maxLength={landingLimits.subtitle} value={landing.subtitle} disabled={disabled} onChange={(e) => set("subtitle", e.target.value)} /></Field>
      <div className="space-y-2">
        <p className="text-sm font-medium" id="sales-body-label">{t("body")}</p>
        <div className="rounded-md border">
          <DocEditorSurface key={revision} content={(landing.body as DocContent | null) ?? emptyContent()} readOnly={disabled} showToolbar={!disabled} handleRef={surface} label={t("body")}
            bodyClassName="w-full px-4 pb-4 [&_.docs-prose]:min-h-24! [&>div]:mt-2" slashExclude={slashExclude} mentions={false}
            onChange={(read) => { readBody.current = read; edited(); }} onNewPage={() => {}} onInsert={() => {}} mentionSource={async () => []} onOutline={() => {}} onStats={() => {}} />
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
      onChange={(ids) => { picked.current = ids; edited(); setLanding((current) => ({ ...current, sampleFileIds: ids, sampleSourceId: ids.length ? pdfIds[0] ?? null : null })); if (!live) void save(); }} />}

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
          <Input id="sales-price" inputMode="decimal" className="min-h-11" value={price} disabled={disabled} aria-describedby="sales-price-free" onChange={(e) => { setProblem(""); edited(); setPrice(e.target.value); }} />
          <FieldDescription id="sales-price-free">{t("free")}</FieldDescription></Field>
        <Field><FieldLabel htmlFor="sales-currency">{t("currency")}</FieldLabel>
          <NativeSelect id="sales-currency" className="min-h-11 w-full" value={currency} disabled={disabled} onChange={(e) => { edited(); setCurrency(e.target.value as LandingCurrency); }}>
            {landingCurrencies.map((code) => <NativeSelectOption key={code} value={code}>{code}</NativeSelectOption>)}</NativeSelect></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field><FieldLabel htmlFor="sales-sale">{t("sale")}</FieldLabel>
          <Input id="sales-sale" inputMode="decimal" className="min-h-11" value={sale} disabled={disabled} aria-invalid={problem ? true : undefined} onChange={(e) => { setProblem(""); edited(); setSale(e.target.value); }} /></Field>
        <Field><FieldLabel htmlFor="sales-starts">{t("saleStarts")}</FieldLabel>
          <Input id="sales-starts" type="datetime-local" className="min-h-11" value={starts} disabled={disabled} onChange={(e) => { setProblem(""); edited(); setStarts(e.target.value); }} /></Field>
        <Field><FieldLabel htmlFor="sales-ends">{t("saleEnds")}</FieldLabel>
          <Input id="sales-ends" type="datetime-local" className="min-h-11" value={ends} disabled={disabled} onChange={(e) => { setProblem(""); edited(); setEnds(e.target.value); }} /></Field>
      </div>
      {problem && <FieldError>{t(`saleProblems.${problem as "amount"}`)}</FieldError>}
    </FormSection>

    {!disabled && !auto && !live && <Button type="button" className="min-h-11" disabled={busy} onClick={() => void save()}>{busy && <Spinner decorative size="sm" />}{busy ? t("saving") : t("save")}</Button>}
    {/* A live page: in reach wherever the long drawer is scrolled to. */}
    {!disabled && live && <div className="sticky bottom-0 z-10 space-y-2 rounded-2xl bg-card p-3 shadow-soft" data-sales-publish="">
      <p className="text-sm text-muted-foreground">{t("liveNote")}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11 flex-1" disabled={busy || !dirty || incomplete} onClick={() => void save()}>{busy && <Spinner decorative size="sm" />}{busy ? t("saving") : t("publishChanges")}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy || !dirty} onClick={() => setDiscarding(true)}>{t("discard")}</Button>
      </div>
    </div>}
    <ConfirmDialog tone="destructive" open={discarding} onOpenChange={setDiscarding} title={t("discardTitle")} cancelLabel={t("keep")} confirmLabel={t("discard")}
      onConfirm={() => { setDiscarding(false); show(fieldsOf(stored.current), false); }} />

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
