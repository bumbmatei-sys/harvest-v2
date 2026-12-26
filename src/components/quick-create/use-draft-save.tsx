"use client";
import { navigationBlocked } from "@/hooks/use-unsaved-changes-guard";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { forgetDraft, keepDraft, saveDraft, type Draft, type Step } from "@/lib/quick-drafts";
import type { Result } from "@/lib/quick-note";
import { notify } from "@/lib/toast";

/** The state every draft drawer shares: busy, the error, the draft once it exists, and where to look after an unknown outcome. */
export function useDraftSave({ listUrl, editorUrl, resumeKey, keyed = false, addressed = false, savedText, onClose }: { listUrl: string; editorUrl?: (id: string) => string; /** Where a draft opened in its editor is remembered. */ resumeKey?: string; /** The create repeats one id or idempotency key, so saving again is safe. */ keyed?: boolean; /** What the toast says when what was created is not a draft (a task). */ savedText?: string; /** The create repeats one web address, so another try is refused rather than doubled. */ addressed?: boolean; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [draft, setDraft] = useState<Draft | null>(null), [maybeSaved, setMaybeSaved] = useState(false);
  const unsure = useRef(false);
  const open = (id: string) => editorUrl?.(id) ?? listUrl;
  async function save(create: (unsure: boolean) => Promise<Result<{ id?: string; version?: number }>>, steps: readonly Step[], openEditor: boolean, title = "") {
    setBusy(true); setError(""); setMaybeSaved(false);
    // With a key, a conflict also means the thing is there (an earlier try with other details).
    const result = await saveDraft(create, steps, draft, keyed || unsure.current);
    setBusy(false); setDraft(result.draft);
    if (!result.ok) {
      unsure.current = unsure.current || result.maybeSaved;
      setMaybeSaved(result.maybeSaved);
      setError(result.maybeSaved ? t(keyed ? "draftMaybeSavedSafe" : "draftMaybeSaved") : result.failed ? `${t(`stepFailed.${result.failed}`)} ${result.error}` : result.error);
      if (result.draft) router.refresh();
      return;
    }
    const url = open(result.draft.id);
    onClose();
    if (resumeKey) { if (openEditor) keepDraft(resumeKey, { title, url }); else forgetDraft(resumeKey); }
    if (openEditor) { if (!navigationBlocked(url)) router.push(url); return; }
    notify.success(savedText ?? t("draftSaved"), { action: { label: t("open"), onClick: () => { if (!navigationBlocked(url)) router.push(url); } } }); router.refresh();
  }
  const link = (maybeSaved || draft) && <Link href={draft ? open(draft.id) : listUrl} onClick={onClose} className="text-primary flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{draft ? t("openDraft") : t("openList")}</Link>;
  // Without a repeatable create or a fixed address, a lost answer ends this drawer's saving: another try could make a second one.
  const blocked = maybeSaved && !keyed && !addressed && !draft;
  return { busy, error, setError, draft, link, blocked, save };
}

/** "Open full editor": saves what is typed as a draft (the required fields first) and opens it there, so nothing is typed twice. */
export function OpenEditorButton({ busy, onOpen }: { busy: boolean; onOpen: (form: FormData) => void }) {
  const t = useTranslations("QuickCreate");
  return <Button type="button" variant="outline" className="h-12 w-full rounded-[13px] text-sm font-semibold" disabled={busy}
    onClick={(event) => { const form = event.currentTarget.form; if (form?.reportValidity()) onOpen(new FormData(form)); }}>{t("openEditor")}</Button>;
}
