"use client";

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { useMoment, useTakesPlace } from "@/components/reader-zone";
import { FileText, Plus, RadioTower } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { FormSection } from "@/components/form-section";
import { StatusBadge } from "@/components/status-badge";
import { LiveNotesPicker, type NotesDoc } from "@/components/communities/live/live-notes-picker";
import { liveTone } from "@/components/communities/live/live-stream";
import { useCrmRequest } from "@/components/crm/request";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { liveCommentsModes, parseLiveVideoUrl, type LiveState } from "@/lib/community-live";
import { fromLocalInput, toLocalInput } from "@/lib/community-live-view";

export type LiveStepEvent = { id: string; title: string; provider_video_id: string; scheduled_start: string; scheduled_end: string | null; state: LiveState;
  comments_mode: (typeof liveCommentsModes)[number]; version: number };
type Draft = { title: string; videoUrl: string; start: string; commentsMode: (typeof liveCommentsModes)[number]; giveUrl: string };

const blank = (): Draft => ({ title: "", videoUrl: "", start: "", commentsMode: "held", giveUrl: "" });
const fromEvent = (event: LiveStepEvent, giveUrl = ""): Draft => ({ title: event.title, videoUrl: `https://youtu.be/${event.provider_video_id}`,
  start: toLocalInput(event.scheduled_start), commentsMode: event.comments_mode, giveUrl });

/**
 * The community editor's Live step (L2), on the EditorShell step pattern and the shared form fields: the community's streams with their state, and a
 * form for one stream (title, video link, start time, comments mode and a give link shown while live). It saves through the Live event routes with the
 * event's version; going live and ending happen in the control room. The start time is fixed once a stream has started. Where documents are on, a saved
 * stream also has its sermon notes: a ministry document chosen in the notes picker (saved through the event route) and an explicit Publish that makes
 * the read-only copy members see (the notes manage route); edits to the document reach members only when published again.
 */
export function CommunityLiveStep({ slug, initial, writable, notesTenant = null }: { slug: string; initial: LiveStepEvent[]; writable: boolean;
  /** The ministry whose documents can be chosen as sermon notes, when documents are on. */ notesTenant?: string | null }) {
  const t = useTranslations("CommunityLive.editor"), states = useTranslations("CommunityLive.states"), takesPlace = useTakesPlace(), ministryZone = useMinistryTimeZone(), request = useCrmRequest(), id = useId();
  const [events, setEvents] = useState(initial), [editing, setEditing] = useState<string | "new" | null>(initial.length ? null : "new");
  const [draft, setDraft] = useState<Draft>(blank), [savedGive, setSavedGive] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [touched, setTouched] = useState(false);
  const current = editing && editing !== "new" ? events.find((event) => event.id === editing) ?? null : null;
  const base = `/api/communities/${slug}/live`;

  useEffect(() => {
    if (!current) return;
    let active = true;
    void request<{ url: string | null }>(`${base}/${current.id}/donation-link`, { method: "GET" }).then((result) => {
      if (!active || !result.ok) return;
      setSavedGive(result.data.url ?? "");
      setDraft((previous) => ({ ...previous, giveUrl: result.data.url ?? "" }));
    });
    return () => { active = false; };
    // Read once per opened stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const open = (event: LiveStepEvent | null) => {
    setEditing(event ? event.id : "new"); setDraft(event ? fromEvent(event) : blank()); setSavedGive(""); setError(""); setNotice(""); setTouched(false);
  };
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => { setNotice(""); setDraft((previous) => ({ ...previous, [key]: value })); };
  const videoValid = parseLiveVideoUrl(draft.videoUrl.trim()) !== null;
  const giveValid = draft.giveUrl.trim() === "" || /^https:\/\/[^\s/?#@]+/.test(draft.giveUrl.trim());
  const startIso = fromLocalInput(draft.start);
  const valid = draft.title.trim().length > 0 && videoValid && startIso !== null && giveValid;
  const started = current !== null && !["draft", "scheduled"].includes(current.state);
  const editable = writable && (current === null || !["cancelled"].includes(current.state));

  async function save(state: LiveState) {
    setTouched(true);
    if (!valid || !startIso) return t("fixFields");
    setBusy(true); setError(""); setNotice("");
    const body = { title: draft.title.trim(), videoUrl: draft.videoUrl.trim(), scheduledStart: current && started ? current.scheduled_start : startIso,
      scheduledEnd: current?.scheduled_end ?? null, state, commentsMode: draft.commentsMode, version: current?.version ?? 0 };
    const result = await request<LiveStepEvent>(current ? `${base}/${current.id}` : base, { method: current ? "PUT" : "POST", body });
    if (!result.ok) { setBusy(false); setError(result.error); return result.error; }
    const saved = result.data;
    if (draft.giveUrl.trim() !== savedGive) {
      const give = await request<{ url: string | null }>(`${base}/${saved.id}/donation-link`, { method: "PUT", body: { url: draft.giveUrl.trim() || null } });
      if (!give.ok) { setBusy(false); setError(give.error); }
      else setSavedGive(give.data.url ?? "");
    }
    setBusy(false);
    setEvents((previous) => [...previous.filter((event) => event.id !== saved.id), saved].sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start)));
    setEditing(saved.id); setNotice(t(state === "cancelled" ? "cancelledNotice" : state === "scheduled" && current?.state !== "scheduled" ? "scheduledNotice" : "savedNotice"));
  }

  const list = <ul className="space-y-2" aria-label={t("streams")}>
    {events.map((event) => <li key={event.id}>
      <button type="button" onClick={() => open(event)} aria-current={editing === event.id ? "true" : undefined}
        className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-start outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-[current=true]:border-primary">
        <span className="min-w-0 flex-1 truncate font-medium">{event.title}</span>
        <StatusBadge tone={liveTone[event.state]} label={states(event.state)} dot />
        <time className="text-sm text-muted-foreground tabular-nums" dateTime={event.scheduled_start}>{takesPlace(event.scheduled_start, ministryZone)}</time>
      </button>
    </li>)}
  </ul>;

  /** Save the stored stream (not unsaved edits in the form) with a new notes choice; the event route checks the version. */
  async function chooseNotes(docId: string | null) {
    if (!current) return t("fixFields");
    const body = { title: current.title, videoUrl: `https://youtu.be/${current.provider_video_id}`, scheduledStart: current.scheduled_start,
      scheduledEnd: current.scheduled_end, state: current.state, commentsMode: current.comments_mode, version: current.version, notesDocId: docId };
    const result = await request<LiveStepEvent>(`${base}/${current.id}`, { method: "PUT", body });
    if (!result.ok) return result.error;
    setEvents((previous) => previous.map((event) => event.id === result.data.id ? result.data : event));
  }

  const form = editing && <Card><CardContent className="space-y-6">
    <FormSection title={current ? t("editTitle") : t("newTitle")} description={t("unlistedNotice")}>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
      <Field data-invalid={touched && !draft.title.trim()}>
        <FieldLabel htmlFor={`${id}-title`}>{t("title")}</FieldLabel>
        <Input id={`${id}-title`} className="min-h-11" value={draft.title} maxLength={120} required disabled={!editable} aria-invalid={touched && !draft.title.trim()} onChange={(e) => set("title", e.target.value)} />
      </Field>
      <Field data-invalid={touched && !videoValid}>
        <FieldLabel htmlFor={`${id}-video`}>{t("video")}</FieldLabel>
        <Input id={`${id}-video`} type="url" inputMode="url" className="min-h-11" value={draft.videoUrl} maxLength={2048} required disabled={!editable}
          aria-invalid={touched && !videoValid} aria-describedby={touched && !videoValid ? `${id}-video-error` : undefined} onChange={(e) => set("videoUrl", e.target.value)} />
        {touched && !videoValid && <FieldError id={`${id}-video-error`}>{t("videoInvalid")}</FieldError>}
      </Field>
      <Field data-invalid={touched && startIso === null}>
        <FieldLabel htmlFor={`${id}-start`}>{t("start")}</FieldLabel>
        <Input id={`${id}-start`} type="datetime-local" className="min-h-11 w-full sm:w-72" value={draft.start} required disabled={!editable || started}
          aria-describedby={started ? `${id}-start-fixed` : undefined} onChange={(e) => set("start", e.target.value)} />
        {started && <FieldDescription id={`${id}-start-fixed`}>{t("startFixed")}</FieldDescription>}
      </Field>
      <FormSection as="fieldset" title={t("comments")}>
        <RadioGroup value={draft.commentsMode} onValueChange={(value) => set("commentsMode", value as Draft["commentsMode"])} disabled={!editable} className="gap-2" aria-label={t("comments")}>
          {liveCommentsModes.map((mode) => <Label key={mode} htmlFor={`${id}-mode-${mode}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
            <RadioGroupItem id={`${id}-mode-${mode}`} value={mode} />{t(`modes.${mode}`)}</Label>)}
        </RadioGroup>
      </FormSection>
      <Field data-invalid={!giveValid}>
        <FieldLabel htmlFor={`${id}-give`}>{t("give")}</FieldLabel>
        <Input id={`${id}-give`} type="url" inputMode="url" className="min-h-11" value={draft.giveUrl} maxLength={2048} disabled={!editable}
          aria-invalid={!giveValid} aria-describedby={!giveValid ? `${id}-give-error` : undefined} onChange={(e) => set("giveUrl", e.target.value)} />
        {!giveValid && <FieldError id={`${id}-give-error`}>{t("giveInvalid")}</FieldError>}
      </Field>
    </FormSection>
    {current && notesTenant && <LiveNotesField key={current.id} base={`${base}/${current.id}/notes/manage`} tenantId={notesTenant} writable={editable} onChoose={chooseNotes} />}
    {editable && <div className="flex flex-wrap gap-2">
      {(current === null || current.state === "draft") && <>
        <Button className="min-h-11" disabled={busy} onClick={() => void save("scheduled")}>{t("schedule")}</Button>
        <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void save("draft")}>{t("saveDraft")}</Button>
      </>}
      {current !== null && current.state !== "draft" && <Button className="min-h-11" disabled={busy} onClick={() => void save(current.state)}>{t("save")}</Button>}
      {current !== null && (current.state === "draft" || current.state === "scheduled") && <ConfirmDialog
        trigger={<Button variant="ghost" className="min-h-11" disabled={busy}>{t("cancelStream")}</Button>}
        title={t("cancelTitle")} description={t("cancelBody")} confirmLabel={t("cancelStream")} cancelLabel={t("keep")} onConfirm={() => save("cancelled")} />}
    </div>}
  </CardContent></Card>;

  return <div className="space-y-4" data-live-step="">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-semibold">{t("streams")}</h3>
      {writable && <Button variant="outline" className="min-h-11" onClick={() => open(null)}><Plus aria-hidden="true" />{t("add")}</Button>}
    </div>
    {events.length ? list : !editing && <EmptyState icon={RadioTower} title={t("empty")} />}
    {form}
  </div>;
}

type NotesConfig = { docId: string | null; publishedAt: string | null };

/**
 * Sermon notes for one saved stream: the chosen document (or none), Choose or Change opens the notes picker, Remove clears the choice, and Publish copies
 * the document's current pages into the read-only copy members see (Publish again after editing it; Unpublish hides it).
 */
function LiveNotesField({ base, tenantId, writable, onChoose }: { base: string; tenantId: string; writable: boolean; onChoose: (docId: string | null) => Promise<string | void> }) {
  const t = useTranslations("CommunityLive.editor.notes"), moment = useMoment(), request = useCrmRequest();
  const [config, setConfig] = useState<NotesConfig | null>(null), [doc, setDoc] = useState<NotesDoc | null>(null);
  const [picking, setPicking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void request<NotesConfig>(base, { method: "GET" }).then(async (result) => {
      if (!active) return;
      if (!result.ok) { setError(result.error); return; }
      setConfig(result.data);
      if (!result.data.docId) return;
      const read = await request<{ doc: NotesDoc }>(`/api/workspaces/${tenantId}/docs/${result.data.docId}`, { method: "GET" });
      if (active) setDoc(read.ok ? { id: read.data.doc.id, title: read.data.doc.title } : { id: result.data.docId, title: "" });
    });
    return () => { active = false; };
  }, [base, request, tenantId]);

  async function choose(next: NotesDoc | null) {
    setError(""); setNotice("");
    const failed = await onChoose(next ? next.id : null);
    if (failed) return failed;
    setDoc(next); setConfig((previous) => ({ docId: next?.id ?? null, publishedAt: previous?.publishedAt ?? null }));
    setNotice(t(next ? "chosen" : "removed"));
  }
  async function publish(action: "publish" | "unpublish") {
    setBusy(true); setError(""); setNotice("");
    const result = await request<{ publishedAt: string | null }>(base, { method: "POST", body: { action } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setConfig((previous) => ({ docId: previous?.docId ?? null, publishedAt: result.data.publishedAt }));
    setNotice(t(action === "publish" ? "publishedNotice" : "unpublishedNotice"));
  }

  return <FormSection title={t("title")}>
    <div className="space-y-3" data-live-notes-field="">
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2">
        <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 break-words font-medium" data-live-notes-doc="">{config === null ? t("loading") : doc ? doc.title || t("untitled") : t("none")}</span>
        {config?.publishedAt
          ? <StatusBadge tone="success" label={t("publishedAt", { when: moment(new Date(config.publishedAt), { dateStyle: "medium", timeStyle: "short" }) })} dot />
          : config && doc && <StatusBadge tone="pending" label={t("notPublished")} dot />}
      </div>
      {writable && config && <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => setPicking(true)}>{t(doc ? "change" : "choose")}</Button>
        {doc && <Button className="min-h-11" disabled={busy} onClick={() => void publish("publish")}>{t(config.publishedAt ? "publishAgain" : "publish")}</Button>}
        {config.publishedAt && <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void publish("unpublish")}>{t("unpublish")}</Button>}
        {doc && !config.publishedAt && <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => void choose(null).then((failed) => { if (failed) setError(failed); })}>{t("remove")}</Button>}
      </div>}
      <LiveNotesPicker tenantId={tenantId} open={picking} chosen={doc?.id ?? null} onOpenChange={setPicking} onChoose={choose} />
    </div>
  </FormSection>;
}
