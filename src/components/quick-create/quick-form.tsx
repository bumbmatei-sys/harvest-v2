"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldLabel } from "@/components/ui/field";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useFormLayout } from "@/hooks/use-form-layout";

/**
 * The quick-create sheet (navigation reference, `edit()`): the shared phone sheet with a title, the form's fields stacked, one full-width button in the reference's light variant (`.primary`: foreground fill, background ink, from the theme tokens) and the
 * error above it. Every quick-create form is this shell over its own fields and its own existing service call; nothing else is drawn here.
 * On desktop it is never a bottom sheet (founder, 22 Dec 2026): the shared dialog, or the right side sheet for the longer forms, with the same fields and validation.
 */
/** The new form look (founder's reference): small muted labels over soft grey 48px fields. Every short drawer uses it, with QuickField. */
export const quickFormClass = "flex flex-col gap-[15px] pt-1 pb-2 [&_input]:h-12 [&_select]:h-12 [&_input]:rounded-[12px] [&_select]:rounded-[12px] [&_textarea]:rounded-[12px] [&_input]:bg-[var(--hv-field)] [&_select]:bg-[var(--hv-field)] [&_textarea]:bg-[var(--hv-field)] [&_textarea]:min-h-24 [&_[data-date-field]]:h-12 [&_[data-date-field]]:rounded-[12px] [&_[data-date-field]]:bg-[var(--hv-field)] [&_input[type=time]]:appearance-none [&_input[type=time]]:text-start";

export function QuickSheet({ fit = false, long = false, context, secondary, title, submitLabel, busyLabel, busy, error, onClose, onSubmit, children, formId, submitDisabled }: {
  /** The drawer stays as tall as its form, also while a picker is open over it. */ fit?: boolean;
  /** A longer form: on desktop it opens at the right side instead of in the dialog. */ long?: boolean;
  /** The muted line under the title ("Grace Church · Team note"). */ context?: string; /** A second, quieter button under the main one. */ secondary?: React.ReactNode;
  /** Keeps the button off while the form still lacks something it needs (a Reminder waits for the signed-in person, so it is never saved unassigned). */ submitDisabled?: boolean;
  title: string; submitLabel: string; busyLabel: string; busy: boolean; error: string; onClose: () => void; onSubmit: (form: FormData) => void; children: React.ReactNode; formId: string;
}) {
  const t = useTranslations("ComponentsAppShell");
  const wide = useMediaQuery("(min-width: 1024px)");
  const desktop = !useFormLayout(true, !wide);
  const change = (open: boolean) => { if (!open && !busy) onClose(); };
  const body = <form className={quickFormClass} noValidate={false} onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); onSubmit(new FormData(event.currentTarget)); }}>
        {context && <p data-quick-context="" className="text-muted-foreground text-xs">{context}</p>}
        {children}
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <Button type="submit" size="lg" className="h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40" disabled={busy || submitDisabled}>{busy ? busyLabel : submitLabel}</Button>
        {secondary}
      </form>;
  if (desktop && long) return <Sheet open onOpenChange={change}>
    <SheetContent side="right" aria-describedby={undefined} className="w-full gap-2 overflow-y-auto sm:max-w-md" data-quick-create={formId}>
      <SheetHeader className="pb-0"><SheetTitle>{title}</SheetTitle></SheetHeader>
      <div className="px-4 pb-4">{body}</div>
    </SheetContent>
  </Sheet>;
  if (desktop) return <Dialog open onOpenChange={change}>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] gap-3 overflow-y-auto sm:max-w-md" data-quick-create={formId}>
      <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
      {body}
    </DialogContent>
  </Dialog>;
  return <PhoneSheet open onOpenChange={change}>
    <PhoneSheetContent fit={fit} title={title} closeLabel={t("phoneBack")} busy={busy} className="max-h-[92dvh]" data-quick-create={formId}>
      {body}
    </PhoneSheetContent>
  </PhoneSheet>;
}

/** A labelled field (label above, 44px control below), the sheet's one field pattern. */
export function QuickField({ id, label, optional, children }: { id: string; label: string; optional?: string; children: React.ReactNode }) {
  return <Field className="gap-[7px]"><FieldLabel htmlFor={id} className="text-muted-foreground text-xs font-medium">{label}{optional && <span className="text-muted-foreground ms-1 text-xs font-normal">{optional}</span>}</FieldLabel>{children}</Field>;
}

/** The rarely used fields, folded. Hidden rather than removed, so what was typed there is still sent. */
export function QuickMore({ children }: { children: React.ReactNode }) {
  const t = useTranslations("QuickCreate"), [open, setOpen] = React.useState(false);
  return <>
    <Button type="button" variant="ghost" className="min-h-11 justify-start px-0 text-sm" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      {t("moreDetails")}{open ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
    </Button>
    {/* A folded field the browser refuses unfolds, so its message can be seen. */}
    <div hidden={!open} onInvalidCapture={() => setOpen(true)} className="flex flex-col gap-[15px]">{children}</div>
  </>;
}
