"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldLabel } from "@/components/ui/field";
import { focusSheet, PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";

/**
 * The quick-create sheet (navigation reference, `edit()`): the shared phone sheet with a title, the form's fields stacked, one full-width button in the reference's light variant (`.primary`: foreground fill, background ink, from the theme tokens) and the
 * error above it. Every quick-create form is this shell over its own fields and its own existing service call; nothing else is drawn here.
 * The same sheet at every width: from 1024px it is a centred dialog (PhoneSheetContent), title in the middle with a round close button, never a side panel.
 */
/** Whether a field that must be filled is still empty: the main button waits for it, in every window the same way. */
const awaitsRequired = (form: HTMLFormElement) => [...form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[required], select[required], textarea[required]")]
  .some((field) => !field.disabled && (field instanceof HTMLInputElement && field.type === "checkbox" ? !field.checked : field.value === ""));

/** One height and one label size for every field, whichever control draws it (founder, 24 Dec 2026). */
const oneFieldSize = "[&_[data-slot=select-trigger]]:!h-12 [&_[data-slot=input-group]]:!h-12 [&_[data-form-row]]:min-h-12 [&_button[role=combobox]]:!min-h-12 [&_[data-slot=field]:not([data-orientation=horizontal])>[data-slot=field-label]]:text-xs [&_[data-slot=field]:not([data-orientation=horizontal])>[data-slot=field-label]]:font-medium [&_[data-slot=field]:not([data-orientation=horizontal])>[data-slot=field-label]]:text-muted-foreground";

/** A quick form's layout. Its fields, choices and button take the shared form look of every drawer and dialog (globals.css, `data-form-look`). */
export const quickFormClass = "flex flex-col gap-[15px] pt-1 pb-2 [&_input]:h-12 [&_select]:h-12 [&_[data-date-field]]:h-12 [&_input[type=time]]:appearance-none [&_input[type=time]]:text-start";

/* The offsets undo the sheet's own bottom padding (24px and the safe area on a phone, 20px from 1024px), so nothing shows under the docked footer. */
const quickFooterClass = "sticky z-10 -mx-3 flex flex-col gap-[15px] bg-[var(--hv-sheet)] px-3 pt-2 bottom-[calc(-24px-env(safe-area-inset-bottom))] -mb-[calc(32px+env(safe-area-inset-bottom))] pb-[calc(24px+env(safe-area-inset-bottom))] lg:-mx-4 lg:-bottom-5 lg:-mb-7 lg:px-4 lg:pb-5";

export function QuickSheet({ fit = false, context, secondary, title, submitLabel, busyLabel, busy, error, onClose, onSubmit, children, formId, submitDisabled, noValidate = false, marker, focusWindow = false }: {
  /** `data-*` markers for the whole window (title, fields and button). */ marker?: Record<`data-${string}`, string>;
  /** For a form that checks its own fields and says what is wrong. */ noValidate?: boolean;
  /** The window itself takes the focus when it opens, so no ring is drawn on its X (a form that starts with no field to type in). */ focusWindow?: boolean;
  /** On a phone the drawer is as tall as its form (up to 80% of the screen), also while a picker is open over it. */ fit?: boolean;
  /** The muted line under the title ("Grace Church · Team note"). */ context?: string; /** A second, quieter button under the main one. */ secondary?: React.ReactNode;
  /** Keeps the button off while the form still lacks something it needs (a Reminder waits for the signed-in person, so it is never saved unassigned). */ submitDisabled?: boolean;
  title: string; submitLabel: string; busyLabel: string; busy: boolean; error: string; onClose: () => void; onSubmit: (form: FormData) => void; children: React.ReactNode; formId: string;
}) {
  const t = useTranslations("ComponentsAppShell");
  const change = (open: boolean) => { if (!open && !busy) onClose(); };
  const [form, setForm] = React.useState<HTMLFormElement | null>(null), [missing, setMissing] = React.useState(false);
  // Watched rather than read on render: fields arrive, leave and are filled by the pickers and by defaults read from the server.
  React.useEffect(() => {
    if (!form) return;
    const check = () => setMissing(awaitsRequired(form));
    const observer = new MutationObserver(check);
    observer.observe(form, { subtree: true, childList: true, attributes: true, attributeFilter: ["required", "disabled", "value"] });
    form.addEventListener("input", check); form.addEventListener("change", check);
    queueMicrotask(check);
    return () => { observer.disconnect(); form.removeEventListener("input", check); form.removeEventListener("change", check); };
  }, [form]);
  // Screens mount the sheet without a Radix trigger, so what had the focus is remembered before the sheet takes it, and given it back afterwards.
  const [opener] = React.useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  React.useEffect(() => () => { setTimeout(() => { if (opener?.isConnected) opener.focus(); }, 0); }, [opener]);
  const body = <form ref={setForm} className={`${quickFormClass} ${oneFieldSize}`} noValidate={noValidate} onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); onSubmit(new FormData(event.currentTarget)); }}>
        {context && <p data-quick-context="" className="text-muted-foreground text-xs">{context}</p>}
        {children}
        {/* The button stays at the bottom of the window while a long form scrolls under it, so it is never below the edge (founder, 24 Dec 2026). */}
        <div data-quick-footer="" className={quickFooterClass}>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <Button type="submit" size="lg" className="h-12 w-full bg-foreground text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40" disabled={busy || submitDisabled || missing}>{busy ? busyLabel : submitLabel}</Button>
        {secondary}
        </div>
      </form>;
  return <PhoneSheet open onOpenChange={change}>
    <PhoneSheetContent fit={fit} title={title} closeLabel={t("phoneBack")} busy={busy} className={fit ? "max-h-[80dvh] overflow-y-auto" : "max-h-[92dvh]"} data-quick-create={formId} {...marker} {...(focusWindow ? { onOpenAutoFocus: focusSheet } : {})}>
      {body}
    </PhoneSheetContent>
  </PhoneSheet>;
}

/** A labelled field (label above, 44px control below), the sheet's one field pattern. */
export function QuickField({ id, label, optional, children }: { id: string; label: string; optional?: string; children: React.ReactNode }) {
  return <Field className="gap-[7px]"><FieldLabel htmlFor={id} className="text-muted-foreground text-xs font-medium">{label}{optional && <span className="text-muted-foreground ms-1 text-xs font-normal">{optional}</span>}</FieldLabel>{children}</Field>;
}

/** The rarely used fields, folded. Hidden rather than removed, so what was typed there is still sent. */
export function QuickMore({ children, defaultOpen = false }: { children: React.ReactNode; /** Open from the start, when something in it was filled in for the person. */ defaultOpen?: boolean }) {
  const t = useTranslations("QuickCreate"), [open, setOpen] = React.useState(defaultOpen);
  return <>
    <Button type="button" variant="ghost" className="min-h-11 justify-start px-0 text-sm" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      {t("moreDetails")}{open ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
    </Button>
    {/* A folded field the browser refuses unfolds, so its message can be seen. */}
    <div hidden={!open} onInvalidCapture={() => setOpen(true)} className="flex flex-col gap-[15px]">{children}</div>
  </>;
}
