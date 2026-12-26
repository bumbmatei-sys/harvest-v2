"use client";
import { SaveClash } from "@/components/save-clash";
import { theirSave } from "@/lib/their-save";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Circle, CircleCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { noteLimit, validNote } from "@/lib/course-progress";

/** Marks the open lesson complete or not complete for the signed-in learner. The server stores it per learner and lesson. */
export function LessonComplete({ slug, lesson, completed, onChange, compact = false }: { slug: string; lesson: string; completed: boolean; onChange: (completed: boolean) => void;
  /** The phone lesson footer: one full-width pill, the saved notice for screen readers only. */ compact?: boolean }) {
  const t = useTranslations("CatalogPublic"), request = useRequest();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function toggle() {
    setBusy(true); setError("");
    const result = await request<{ completed: boolean }>(`/api/catalog/${slug}/lessons/${lesson}/progress`, { method: "PUT", body: { completed: !completed } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    onChange(result.data.completed);
  }
  if (compact) return <div className="min-w-0 flex-1">
    {error && <Alert variant="destructive" role="alert" className="mb-2"><AlertDescription>{error}</AlertDescription></Alert>}
    <Button type="button" variant={completed ? "outline" : "default"} className="h-11 w-full rounded-full" disabled={busy} aria-pressed={completed} onClick={() => void toggle()} data-lesson-complete>
      {busy ? <Spinner decorative size="sm" /> : completed ? <Check aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}{t(completed ? "completed" : "markComplete")}
    </Button>
    <span role="status" className="sr-only">{completed ? t("completedNotice") : ""}</span>
  </div>;
  return <div className="space-y-3">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant={completed ? "outline" : "default"} className="min-h-11" disabled={busy} aria-pressed={completed} onClick={() => void toggle()} data-lesson-complete>
        {busy ? <Spinner decorative size="sm" /> : completed ? <Check aria-hidden="true" /> : <Circle aria-hidden="true" />}{t(completed ? "completed" : "markComplete")}
      </Button>
      <span role="status" className="text-sm text-muted-foreground">{completed ? t("completedNotice") : ""}</span>
    </div>
  </div>;
}

export type LessonDrafts = Map<string, { body: string; saved: string }>;

/** The learner's private note on the open lesson: plain text, saved on request. Only the learner can read it. */
export function LessonNote({ slug, lesson, initial, drafts }: { slug: string; lesson: string; initial: string; /** The learner screen's unsaved words by lesson: another lesson tab takes this card away, and they come back with it. */ drafts: LessonDrafts }) {
  const t = useTranslations("CatalogPublic"), request = useRequest(), id = useId();
  const [body, setBody] = useState(() => drafts.get(lesson)?.body ?? initial), [saved, setSaved] = useState(() => drafts.get(lesson)?.saved ?? initial), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [theirs, setTheirs] = useState<string | null>(null);
  const invalid = !validNote(body);
  // What the server holds as far as this screen knows: a save that ended after the card was away and back is in `drafts`, not in this card's state.
  const held = () => drafts.get(lesson)?.saved ?? saved;
  async function save(from = held()) {
    if (invalid) return;
    setBusy(true); setError(""); setNotice(""); setTheirs(null);
    const result = await request<{ saved: true }>(`/api/catalog/${slug}/lessons/${lesson}/note`, { method: "PUT", body: { body, was: from } });
    setBusy(false);
    if (!result.ok) {
      const stored = theirSave<{ body: string }>(result);
      if (stored) setTheirs(stored.body); else setError(result.error);
      return;
    }
    // Forget the kept words only if they are the ones that were sent: words typed while the save ran stay, now measured against what was sent.
    const kept = drafts.get(lesson);
    if (kept && kept.body !== body) drafts.set(lesson, { body: kept.body, saved: body }); else drafts.delete(lesson);
    setSaved(body); setNotice(t(body.trim() ? "noteSaved" : "noteDeleted"));
  }
  return <Card className="gap-4">
    <CardHeader><CardTitle><h3 className="text-base font-semibold">{t("notesTitle")}</h3></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {theirs !== null && <SaveClash theirs={[{ label: t("noteLabel"), value: theirs }]} device disabled={busy} onMine={() => { setSaved(theirs); void save(theirs); }} onTheirs={() => { drafts.delete(lesson); setBody(theirs); setSaved(theirs); setTheirs(null); }} />}
      <Field data-invalid={invalid ? true : undefined}>
        <FieldLabel htmlFor={`${id}-note`}>{t("noteLabel")}</FieldLabel>
        <Textarea id={`${id}-note`} rows={5} value={body} maxLength={noteLimit} aria-invalid={invalid ? true : undefined} aria-describedby={`${id}-private`}
          onChange={(event) => { drafts.set(lesson, { body: event.target.value, saved: held() }); setBody(event.target.value); setNotice(""); }} />
        {invalid && <FieldError>{t("noteInvalid")}</FieldError>}
        <p id={`${id}-private`} className="text-xs text-muted-foreground">{t("notePrivate")}</p>
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" className="min-h-11" disabled={busy || invalid || body === saved} onClick={() => void save()}>
          {busy && <Spinner decorative size="sm" />}{t("saveNote")}</Button>
        <span role="status" className="text-sm text-muted-foreground">{notice}</span>
      </div>
    </CardContent>
  </Card>;
}
