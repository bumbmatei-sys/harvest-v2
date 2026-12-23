"use client";
import { navigationBlocked } from "@/hooks/use-unsaved-changes-guard";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { forgetDraft, keptDraft } from "@/lib/quick-drafts";
import { QuickSheet } from "./quick-form";

/** After "Open full editor" and coming back: the drawer offers that draft again, so a second one is only ever made on purpose. */
export function QuickResume({ draftKey, title, onClose, children }: { draftKey: string; /** The drawer's own heading. */ title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useTranslations("QuickCreate"), router = useRouter();
  const [draft, setDraft] = useState(() => keptDraft(draftKey));
  if (!draft) return children;
  return <QuickSheet formId="resume" title={title} submitLabel={t("openDraft")} busyLabel={t("openDraft")} busy={false} error="" onClose={onClose}
    onSubmit={() => { onClose(); if (!navigationBlocked(draft.url)) router.push(draft.url); }}
    secondary={<Button type="button" variant="outline" className="h-12 w-full rounded-[13px] text-sm font-semibold" onClick={() => { forgetDraft(draftKey); setDraft(null); }}>{t("startNew")}</Button>}>
    <p role="status" className="text-[15px] font-medium [overflow-wrap:anywhere]">{t("resumeDraft", { title: draft.title })}</p>
  </QuickSheet>;
}
