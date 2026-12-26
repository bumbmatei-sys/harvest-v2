/** Harvest-owned, no kit code: the replay reuses LessonVideoPlayer (lesson-video.tsx), the host form is a full-screen phone form (phone-form.ts, dashboard-modal19 pattern, approved 2026-12-03) on the shared Dialog and Field parts, Remove uses ConfirmDialog (alert-dialog1). Notes: docs/ui-sources.md, Harvest Mobile M20. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SaveClash } from "@/components/save-clash";
import { settle, threeWay } from "@/lib/three-way";
import { theirSave } from "@/lib/their-save";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { useRequest } from "@/hooks/use-request";
import { parseVideoLink } from "@/lib/lesson-video";
import { phoneFormDialog } from "@/lib/phone-form";
import { notify } from "@/lib/toast";

export type Replay = { url: string; recap: string };
const recapLimit = 1000;

/**
 * A past event's replay and recap (Eden 22): the replay plays inside Harvest when the link is from a video site Harvest can frame (the lesson
 * player, nothing loads before play); any other link opens in a new tab. The recap follows as text. Hosts (owners, admins, moderators) add, edit or
 * remove both in a full-screen form; the server allows it only after the event ended.
 */
export function EventReplay({ slug, eventId, title, initial, canEdit }: { slug: string; eventId: string; title: string; initial: Replay | null; canEdit: boolean }) {
  const t = useTranslations("CommunityExtras"), router = useRouter(), request = useRequest();
  const [replay, setReplay] = useState(initial), [open, setOpen] = useState(false), [confirm, setConfirm] = useState(false);
  const [url, setUrl] = useState(initial?.url ?? ""), [recap, setRecap] = useState(initial?.recap ?? "");
  // What the form was opened with, and a newer replay another host saved.
  const [was, setWas] = useState<Replay | null>(initial), [theirs, setTheirs] = useState<{ replay: Replay | null; next: Replay | null } | null>(null);
  const [error, setError] = useState<{ url?: string; recap?: string; form?: string }>({}), [busy, setBusy] = useState(false);
  const video = replay ? parseVideoLink(replay.url) : null;
  const endpoint = `/api/communities/${encodeURIComponent(slug)}/events/${encodeURIComponent(eventId)}/replay`;

  async function save(next: Replay | null, from = was) {
    setBusy(true); setTheirs(null);
    const result = await request<{ replay: Replay | null }>(endpoint, { method: "PUT", body: { replay: next, was: from } });
    setBusy(false);
    if (!result.ok) {
      const answer = theirSave<{ replay: Replay | null } | Replay>(result);
      if (answer) { setTheirs({ replay: "replay" in answer ? answer.replay : answer, next }); setOpen(true); return false; }
      setError({ form: result.error }); notify.error(result.error, { id: "community-replay" }); return false;
    }
    setReplay(result.data.replay); notify.success(t(next ? "replaySaved" : "replayRemoved"), { id: "community-replay" }); router.refresh();
    return true;
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const link = url.trim(), text = recap.trim(), problems: typeof error = {};
    if (!/^https:\/\/[^\s\\]+$/.test(link)) problems.url = t("replayLinkInvalid");
    if (!text || [...text].length > recapLimit) problems.recap = t("recapInvalid");
    setError(problems);
    if (Object.keys(problems).length) return;
    if (await save({ url: link, recap: text })) setOpen(false);
  }

  if (!replay && !canEdit) return null;
  return <section className="min-w-0 space-y-4" aria-labelledby="event-replay" data-event-replay="">
    <div className="flex items-center justify-between gap-3">
      <h3 id="event-replay" className="text-base font-semibold">{t("replay")}</h3>
      {canEdit && <Dialog open={open} onOpenChange={(next) => { if (next) { setUrl(replay?.url ?? ""); setRecap(replay?.recap ?? ""); setWas(replay); setTheirs(null); setError({}); } setOpen(next); }}>
        <DialogTrigger asChild><Button type="button" variant="outline" size="responsive" data-replay-edit="">{t(replay ? "editReplay" : "addReplay")}</Button></DialogTrigger>
        <DialogContent className={phoneFormDialog} data-phone-form="">
          <form onSubmit={(event) => void submit(event)} className="space-y-5" noValidate>
            <DialogHeader><DialogTitle>{t(replay ? "editReplay" : "addReplay")}</DialogTitle></DialogHeader>
            {theirs && <SaveClash disabled={busy}
              theirs={theirs.replay ? (was && theirs.next ? threeWay<Replay>(was, theirs.next, theirs.replay).clashes : ["url", "recap"] as const).map((key) => ({ label: t(key === "url" ? "replayLink" : "recapField"), value: theirs.replay![key] })) : [{ label: t("replayLink"), value: "" }]}
              onMine={() => { const next = theirs.next && theirs.replay && was ? settle<Replay>(was, theirs.next, theirs.replay, "mine") : theirs.next; setUrl(next?.url ?? ""); setRecap(next?.recap ?? ""); setWas(theirs.replay); void save(next, theirs.replay).then((saved) => { if (saved) setOpen(false); }); }}
              onTheirs={() => { const next = theirs.next && theirs.replay && was ? settle<Replay>(was, theirs.next, theirs.replay, "theirs") : theirs.replay; setReplay(theirs.replay); setUrl(next?.url ?? ""); setRecap(next?.recap ?? ""); setWas(theirs.replay); setTheirs(null); router.refresh(); }} />}
            {error.form && <p role="alert" className="text-sm text-destructive">{error.form}</p>}
            <Field data-invalid={error.url ? true : undefined}><FieldLabel htmlFor="replay-url">{t("replayLink")}</FieldLabel>
              <Input id="replay-url" type="url" inputMode="url" value={url} maxLength={2048} aria-invalid={error.url ? true : undefined} onChange={(event) => { setUrl(event.target.value); setError((current) => ({ ...current, url: undefined })); }} />
              {error.url && <FieldError>{error.url}</FieldError>}</Field>
            <Field data-invalid={error.recap ? true : undefined}><FieldLabel htmlFor="replay-recap">{t("recapField")}</FieldLabel>
              <Textarea id="replay-recap" rows={6} value={recap} maxLength={recapLimit} aria-invalid={error.recap ? true : undefined} onChange={(event) => { setRecap(event.target.value); setError((current) => ({ ...current, recap: undefined })); }} />
              {error.recap && <FieldError>{error.recap}</FieldError>}</Field>
            <DialogFooter className="gap-2">
              {replay && <Button type="button" variant="ghost" className="min-h-11 text-destructive" onClick={() => setConfirm(true)}>{t("removeReplay")}</Button>}
              <Button type="submit" className="min-h-11" disabled={busy}>{t("save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>}
    </div>
    {replay && <>
      {video ? <LessonVideoPlayer video={video} title={title} />
        : <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><a href={replay.url} target="_blank" rel="noopener noreferrer" data-replay-link="">
          <ExternalLink aria-hidden="true" />{t("openReplay")}<span className="sr-only"> {t("replayNewTab")}</span></a></Button>}
      <div className="space-y-1" data-replay-recap="">
        <h4 className="text-sm font-semibold">{t("recap")}</h4>
        <p className="whitespace-pre-line break-words text-sm">{replay.recap}</p>
      </div>
    </>}
    <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={t("removeReplay")} cancelLabel={t("cancel")} confirmLabel={t("removeReplay")}
      onConfirm={async () => { if (await save(null)) setOpen(false); }} />
  </section>;
}
