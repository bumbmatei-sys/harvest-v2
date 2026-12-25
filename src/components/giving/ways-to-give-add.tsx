/** Derived from Shadcn UI Kit item dashboard-modal22 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Giving screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Ellipsis, Link2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { GivingTile } from "@/components/giving/giving-logos";
import { GivingPanel } from "@/components/giving/ways-to-give-panel";
import { GivingRowBody, useGivingLine } from "@/components/giving/ways-to-give";
import { useRequest } from "@/hooks/use-request";
import { formatIban, givingFieldIssues, givingKindForLink, givingKindRules, givingKinds, givingLimits, givingUrl, givingValueIssue, type GivingFieldIssue, type GivingKind, type GivingMethodInput } from "@/lib/ways-to-give";
import type { GivingMethod } from "@/server/ways-to-give";

/** The choices shown first; the rest of the approved services are behind More. */
const first: readonly GivingKind[] = ["paypal", "wise", "revolut", "venmo", "cash_app", "zelle", "bank_transfer", "gofundme", "patreon", "ko_fi", "justgiving"];

type Draft = { kind: GivingKind; label: string; value: string; accountHolder: string; iban: string; bic: string; note: string };
const fromMethod = (m: GivingMethod): Draft => ({ kind: m.kind, label: m.label, value: m.url ?? m.handle ?? "", accountHolder: m.accountHolder ?? "", iban: m.iban ? formatIban(m.iban) : "", bic: m.bic ?? "", note: m.note ?? "" });
/** A kind that takes a link or a username decides which by what was typed: an address with a path is a link. */
const isLink = (kind: GivingKind, value: string) => givingKindRules[kind].handle === "none" || /[/]|^https?:/i.test(value) || givingUrl(kind, value) !== null;

export function toInput(draft: Draft, enabled: boolean): GivingMethodInput {
  const rule = givingKindRules[draft.kind], value = draft.value.trim();
  const link = rule.url !== "none" && value && isLink(draft.kind, value);
  return { kind: draft.kind, label: draft.label, enabled, note: draft.note || null,
    url: link ? (/^[a-z]+:/i.test(value) ? value : `https://${value}`) : null,
    handle: !link && rule.handle !== "none" ? value || null : null,
    iban: rule.bank ? draft.iban || null : null, bic: rule.bank ? draft.bic || null : null,
    accountHolder: rule.bank || rule.holder ? draft.accountHolder || null : null };
}

/**
 * Add or change one way to give (founder drawings, 24 Dec 2026): first paste a link, which is recognized by its address, or choose a service; then the few
 * fields that service takes, with how it will look. A drawer on a phone, a window on a computer.
 */
export function AddWayPanel({ endpoint, method, onClose, onSaved, onRemoved }: { endpoint: string; method: GivingMethod | null; onClose: () => void; onSaved: (method: GivingMethod) => void; onRemoved?: (id: string) => void }) {
  const t = useTranslations("WaysToGive");
  const request = useRequest(), line = useGivingLine();
  const blank = (kind: GivingKind, value = ""): Draft => ({ kind, label: givingKindRules[kind].bank || givingKindRules[kind].holder ? t(`kinds.${kind}`) : t("buttonText", { platform: t(`kinds.${kind}`) }), value, accountHolder: "", iban: "", bic: "", note: "" });
  const [draft, setDraft] = useState<Draft | null>(method ? fromMethod(method) : null);
  const [start, setStart] = useState(() => JSON.stringify(method ? fromMethod(method) : null));
  const [touched, setTouched] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [removing, setRemoving] = useState(false);
  const [paste, setPaste] = useState(""), [unknown, setUnknown] = useState(false), [more, setMore] = useState(false);

  const open = (next: Draft) => { setStart(JSON.stringify(next)); setDraft(next); };

  function recognize(value: string) {
    const found = givingKindForLink(value);
    if (!found) { setUnknown(value.trim() !== ""); return; }
    setUnknown(false); open(blank(found.kind, found.url));
  }
  async function pasteFromClipboard() {
    try { const text = await navigator.clipboard.readText(); setPaste(text); recognize(text); }
    catch { document.getElementById("giving-paste")?.focus(); }
  }

  if (!draft) {
    const listed = more ? [...givingKinds].filter((kind) => !first.includes(kind)) : first;
    const services = givingKinds.filter((kind) => givingKindRules[kind].url !== "none").map((kind) => t(`kinds.${kind}`)).join(", ");
    return <GivingPanel title={t("addTitle")} onClose={onClose} onBack={more ? () => setMore(false) : undefined} data-giving-add="">
      <form noValidate onSubmit={(event) => { event.preventDefault(); recognize(paste); }} className="flex min-h-[52px] items-center gap-2 rounded-2xl border-2 border-primary bg-card ps-4 pe-1.5">
        <Link2 aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <input id="giving-paste" type="url" inputMode="url" autoComplete="off" className="min-h-11 w-full min-w-0 border-0 bg-transparent! p-0 text-base shadow-none outline-none" aria-label={t("paste")} placeholder={t("paste")} value={paste} aria-invalid={unknown || undefined}
          aria-describedby={unknown ? "giving-paste-error" : undefined} onChange={(event) => { setPaste(event.target.value); setUnknown(false); }} onPaste={(event) => { const text = event.clipboardData.getData("text"); if (!paste) { event.preventDefault(); setPaste(text); recognize(text); } }} />
        {paste ? <Button type="submit" variant="ghost" className="min-h-11 font-semibold text-primary">{t("next")}</Button>
          : <Button type="button" variant="ghost" className="min-h-11 font-semibold text-primary" onClick={() => void pasteFromClipboard()}>{t("pasteButton")}</Button>}
      </form>
      {unknown && <p id="giving-paste-error" role="alert" className="text-sm text-destructive">{t("unknownLink", { services })}</p>}
      <p className="text-sm font-medium text-muted-foreground">{t("orChoose")}</p>
      <ul className="grid grid-cols-4 gap-x-2 gap-y-4" data-giving-choices="">
        {listed.map((kind) => <li key={kind}>
          <button type="button" data-giving-choice={kind} className="flex w-full min-w-0 flex-col items-center gap-1.5 rounded-xl text-center text-[13px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={() => open(blank(kind))}>
            <GivingTile kind={kind} size="lg" /><span className="break-words">{kind === "bank_transfer" ? t("bankShort") : t(`kinds.${kind}`)}</span></button>
        </li>)}
        {!more && <li><button type="button" data-giving-choice="more" className="flex w-full flex-col items-center gap-1.5 rounded-xl text-[13px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={() => setMore(true)}>
          <GivingTile size="lg" icon={Ellipsis} />{t("more")}</button></li>}
      </ul>
    </GivingPanel>;
  }

  const rule = givingKindRules[draft.kind], body = toInput(draft, method?.enabled ?? true), issues = givingFieldIssues(body);
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const problem = (key: string): GivingFieldIssue | undefined => !touched ? undefined : key === "value" ? givingValueIssue(issues) : (issues as Record<string, GivingFieldIssue | undefined>)[key];
  const linkOnly = rule.handle === "none" && !rule.bank, either = rule.url === "optional";
  const recognized = !rule.bank && body.url ? givingUrl(draft.kind, body.url) !== null : false;

  function field(key: keyof Draft, label: React.ReactNode, max: number, issueKey: string, extra: React.ComponentProps<typeof Input> = {}) {
    const issue = problem(issueKey);
    return <Field data-invalid={issue !== undefined}>
      <FieldLabel htmlFor={`giving-${key}`}>{label}</FieldLabel>
      <Input id={`giving-${key}`} className="min-h-[52px]! rounded-2xl border-0 bg-muted px-4 text-base" maxLength={max} value={draft![key]} aria-invalid={issue !== undefined}
        onChange={(event) => set({ [key]: event.target.value })} {...extra} />
      {issue && <FieldError>{t(`issues.${issue}`)}</FieldError>}
    </Field>;
  }
  const optional = (label: string) => <>{label} <span className="font-normal text-muted-foreground">{t("optional")}</span></>;

  async function save(event: React.FormEvent) {
    event.preventDefault(); setTouched(true); setError("");
    if (Object.keys(issues).length) return;
    setBusy(true);
    const result = method ? await request<GivingMethod>(`${endpoint}/${method.id}`, { method: "PATCH", body: { version: method.version, method: body } })
      : await request<GivingMethod>(endpoint, { method: "POST", body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    onSaved(result.data);
  }
  async function remove() {
    const result = await request<{ id: string }>(`${endpoint}/${method!.id}`, { method: "DELETE" });
    if (!result.ok) return result.error;
    onRemoved?.(method!.id);
  }
  const preview = { kind: draft.kind, label: draft.label || t(`kinds.${draft.kind}`), note: draft.note || null, handle: body.handle ?? null, url: body.url ?? null };

  return <GivingPanel title={t(`kinds.${draft.kind}`)} onClose={onClose} onBack={method ? undefined : () => { setDraft(null); setTouched(false); setError(""); }} busy={busy} dirty={JSON.stringify(draft) !== start} data-giving-form={draft.kind}>
    <form noValidate onSubmit={(event) => void save(event)} className="grid gap-4">
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {rule.bank ? <>
        {field("accountHolder", t("fields.accountHolder"), givingLimits.holder, "accountHolder", { autoComplete: "off" })}
        {field("iban", t("fields.iban"), 50, "iban", { autoCapitalize: "characters", spellCheck: false, autoComplete: "off" })}
        {field("bic", optional(t("fields.bic")), 20, "bic", { autoCapitalize: "characters", spellCheck: false, autoComplete: "off" })}
        {field("note", optional(t("fields.reference")), givingLimits.note, "note")}
      </> : <>
        <div className="grid gap-2">
          {field("value", linkOnly ? t("fields.url") : either ? t("fields.linkOrName") : t("fields.zelle"), linkOnly ? givingLimits.url : either ? givingLimits.url : givingLimits.handle, "value",
            { autoCapitalize: "none", spellCheck: false, autoComplete: "off", inputMode: linkOnly ? "url" : "text" })}
          {recognized && !problem("value") && <p className="flex items-center gap-1.5 text-sm font-medium text-success" data-giving-recognized=""><Check aria-hidden="true" className="size-4" />{t("recognized", { platform: t(`kinds.${draft.kind}`) })}</p>}
        </div>
        {rule.holder ? field("accountHolder", t("fields.accountName"), givingLimits.holder, "accountHolder", { autoComplete: "off" })
          : field("label", t("fields.buttonText"), givingLimits.label, "label")}
        {field("note", optional(t("fields.line")), givingLimits.note, "note", { placeholder: line({ ...preview, note: null }) })}
      </>}
      <div className="grid gap-2"><p className="text-sm font-medium">{t("howItLooks")}</p>
        <div className="flex min-h-[66px] items-center gap-3 rounded-[20px] bg-card px-3.5 py-2.5 shadow-soft" data-giving-look=""><GivingRowBody method={preview} /></div></div>
      <Button type="submit" data-accent-action="" className="min-h-[52px] w-full rounded-full text-base" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
      {method && onRemoved && <Button type="button" variant="ghost" className="min-h-11 w-full text-destructive" disabled={busy} onClick={() => setRemoving(true)}>{t("removeItem")}</Button>}
    </form>
    <ConfirmDialog open={removing} onOpenChange={setRemoving} title={t("removeTitle")} description={t("removeBody", { label: draft.label })} cancelLabel={t("cancel")} confirmLabel={t("removeConfirm")} onConfirm={remove} />
  </GivingPanel>;
}
