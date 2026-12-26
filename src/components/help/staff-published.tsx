"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Flag, Megaphone } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { illustrationGroups } from "@/components/illustration/illustrations";
import { StaffTitle } from "@/components/platform/staff-side-frame";
import { ResponsivePanel } from "@/components/responsive-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { helpLimits, helpStates, type HelpState } from "@/lib/help";
import { choice, helpCard, StateBadge, Tile } from "./help-parts";

type Published = { issues: { id: string; title: string; body: string; state: HelpState; published: boolean; count: number }[]; news: { id: string; title: string; body: string; picture: string | null; published: boolean }[] };
export type Draft = { kind: "issue" | "news"; id: string | null; title: string; text: string; state: HelpState; published: boolean; picture: string | null };
const api = "/api/platform/help/published";
export const newDraft = (kind: "issue" | "news", published = false): Draft => ({ kind, id: null, title: "", text: "", state: "working", published, picture: null });

/** Writing one known issue or piece of news, in a panel over the page it was opened from. */
export function PublishedEditor({ draft, onChange, onClose, onSaved }: { draft: Draft | null; onChange: (draft: Draft) => void; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("StaffHelp"), h = useTranslations("Help"), request = useRequest();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save() {
    if (!draft) return;
    setBusy(true); setError("");
    const result = await request(api, { method: "PUT", body: { kind: draft.kind, id: draft.id, title: draft.title, text: draft.text, published: draft.published, ...(draft.kind === "issue" ? { state: draft.state } : { picture: draft.picture }) } });
    setBusy(false);
    if (!result.ok) { setError(result.status === 401 ? t("signInAgain") : result.error); return; }
    onSaved();
  }
  return <ResponsivePanel fit open={draft !== null} onOpenChange={(open) => { if (!open) { setError(""); onClose(); } }} title={h(draft?.kind === "news" ? "whatsNew" : "knownIssues")} name="data-staff-draft">
    {draft && <form className="space-y-3 px-1 pt-1" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <p className="text-sm text-muted-foreground">{t("ownWords")}</p>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <Input value={draft.title} maxLength={helpLimits.title} onChange={(event) => onChange({ ...draft, title: event.target.value })} aria-label={t("titleField")} placeholder={t("titleField")} className="h-12 rounded-2xl border-0 bg-muted" />
      <Textarea rows={3} value={draft.text} maxLength={helpLimits.published} onChange={(event) => onChange({ ...draft, text: event.target.value })} aria-label={t("textField")} placeholder={t("textField")} className="rounded-2xl border-0 bg-muted" />
      {draft.kind === "issue" ? <div role="group" aria-label={t("state")} className="flex flex-wrap gap-2">{helpStates.map((id) => <button key={id} type="button" aria-pressed={draft.state === id} className={choice(draft.state === id)} onClick={() => onChange({ ...draft, state: id })}>{h(`states.${id}`)}</button>)}</div>
        : <NativeSelect value={draft.picture ?? ""} aria-label={t("drawing")} onChange={(event) => onChange({ ...draft, picture: event.target.value || null })} className="min-h-11">
          <NativeSelectOption value="">{t("noDrawing")}</NativeSelectOption>{illustrationGroups.help.map((name) => <NativeSelectOption key={name} value={name}>{t(`drawings.${name}`)}</NativeSelectOption>)}</NativeSelect>}
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">{t("showIt")}<Switch checked={draft.published} onCheckedChange={(on) => onChange({ ...draft, published: on })} /></label>
      <Button type="submit" className="h-12 w-full rounded-full" disabled={busy || !draft.title.trim()}>{busy && <Spinner decorative size="sm" />}{t("save")}</Button>
    </form>}
  </ResponsivePanel>;
}

/** "Known issues" or "What's new" as staff keep them: their own page, one card of rows. */
export function StaffPublished({ kind, publish }: { kind: "issue" | "news"; publish: boolean }) {
  const t = useTranslations("StaffHelp"), h = useTranslations("Help"), request = useRequest();
  const [published, setPublished] = useState<Published | null>(null), [draft, setDraft] = useState<Draft | null>(null), [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await request<Published>(api, { method: "GET" });
    if (result.ok) setPublished(result.data); else setError(result.status === 401 ? t("signInAgain") : result.error);
  }, [request, t]);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  const items = published ? kind === "issue" ? published.issues : published.news : null;
  const label = h(kind === "issue" ? "knownIssues" : "whatsNew");

  return <div className="space-y-4" data-staff-published={kind}>
    <StaffTitle title={label} action={publish && <Button type="button" className="min-h-11 rounded-full bg-foreground px-5 text-[15px] font-semibold text-background hover:bg-foreground/90" aria-label={t("add", { list: label })} onClick={() => setDraft(newDraft(kind))}>{t("addShort")}</Button>} />
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {!items ? !error && <p className="flex justify-center py-10"><Spinner decorative size="sm" /></p>
      : items.length === 0 ? <div className={helpCard}><EmptyState illustration="helpAllWell" title={t("nothing")} headingLevel={2} /></div>
      : <ul className={`m-0 list-none divide-y px-3.5 py-0 ${helpCard}`}>{items.map((item) => {
        const row = <>
          <Tile icon={kind === "issue" ? Flag : Megaphone} tone={kind === "issue" ? "red" : "gold"} className="size-[42px]" />
          <span className="min-w-0 flex-1"><span className="line-clamp-2 text-base font-semibold">{item.title}</span><span className="block text-[13.5px] text-muted-foreground">{"count" in item ? t(item.published ? "shownMeToo" : "draftMeToo", { count: item.count }) : t(item.published ? "shownNow" : "draft")}</span></span>
          {"state" in item && <StateBadge state={item.state} label={h(`states.${item.state}`)} />}</>;
        return <li key={item.id}>{publish ? <button type="button" aria-label={t("editNamed", { title: item.title })} className="flex min-h-[68px] w-full items-center gap-3 py-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => setDraft({ kind, id: item.id, title: item.title, text: item.body, state: "state" in item ? item.state : "working", published: item.published, picture: "picture" in item ? item.picture : null })}>{row}</button>
          : <div className="flex min-h-[68px] items-center gap-3 py-2.5">{row}</div>}</li>;
      })}</ul>}
    <PublishedEditor draft={draft} onChange={setDraft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); void load(); }} />
  </div>;
}
