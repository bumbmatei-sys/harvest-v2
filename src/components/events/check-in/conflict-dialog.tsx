/** Derived from Shadcn UI Kit item dashboard-modal10 (premium), registry retrieved 2026-12-09, approved 2026-12-09 (check-in "Which version to keep?"). Kit layout; local changes: docs/ui-sources.md (a phone drawer, a centred window from 1024px). */
"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";

import { Button } from "@/components/ui/button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { StatusBadge } from "@/components/status-badge";
import type { PendingConflict } from "./use-check-in";

/** Rendered with key = the conflict's action id, so the choice starts at Keep mine for each conflict.
 * Keep mine (send my action again on top of the current version) or keep the current one (drop mine). Later closes and asks again next time. */
export function ConflictDialog({ conflict, open, onLater, onResolve }: { conflict: PendingConflict | null; open: boolean; onLater: () => void; onResolve: (choice: "mine" | "current") => Promise<void> }) {
  const t = useTranslations("CheckIn"), moment = useMoment();
  const [choice, setChoice] = React.useState<"mine" | "current">("mine");
  const [busy, setBusy] = React.useState(false);
  if (!conflict) return null;
  const time = (iso: string | null) => (iso ? moment(new Date(iso), { hour: "numeric", minute: "2-digit" }) : null);
  const mineChecked = conflict.entry.action === "check_in";
  const options = [
    { id: "mine" as const, title: t("keepMine"), checked: mineChecked, at: time(conflict.entry.occurredAt) },
    { id: "current" as const, title: t("keepCurrent"), checked: conflict.current.checkedIn, at: time(conflict.current.checkedInAt) },
  ];
  const name = conflict.current.name || conflict.entry.name || t("unnamed");
  return <PhoneSheet open={open} onOpenChange={(next) => { if (!next) onLater(); }}>
    <PhoneSheetContent title={t("conflictTitle")} closeLabel={t("close")} className="overflow-y-auto" data-conflict-dialog="">
      <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("conflictBody", { name })}</p>

      <RadioGroup aria-label={t("conflictTitle")} value={choice} onValueChange={(value) => setChoice(value as "mine" | "current")}>
        {options.map((option) => {
          const state = t(option.checked ? "stateCheckedIn" : "stateNotCheckedIn");
          return <FieldLabel key={option.id} htmlFor={`conflict-${option.id}`} className="min-h-11">
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>
                  <span id={`conflict-${option.id}-title`}>{option.title}</span>
                  <StatusBadge dot tone={option.checked ? "success" : "neutral"} label={state} />
                </FieldTitle>
                {/* The badge says the state; this line only adds when. */}
                <FieldDescription id={`conflict-${option.id}-state`}>
                  {option.at ? t("atTime", { time: option.at }) : <span className="sr-only">{state}</span>}
                </FieldDescription>
              </FieldContent>
              <RadioGroupItem value={option.id} id={`conflict-${option.id}`} className="relative max-lg:after:absolute max-lg:after:-inset-3.5" aria-labelledby={`conflict-${option.id}-title`} aria-describedby={`conflict-${option.id}-state`} />
            </Field>
          </FieldLabel>;
        })}
      </RadioGroup>

      <div className="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end">
        <Button variant="outline" className="rounded-full max-lg:min-h-11" onClick={onLater}>
          {t("later")}
        </Button>
        <Button className="rounded-full max-lg:min-h-11" disabled={busy} onClick={async () => { setBusy(true); try { await onResolve(choice); } finally { setBusy(false); } }}>{t("keep")}</Button>
      </div>
      </div>
    </PhoneSheetContent>
  </PhoneSheet>;
}
