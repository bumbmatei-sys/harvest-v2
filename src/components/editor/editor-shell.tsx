"use client";
import { SignInAgainArea } from "@/components/sign-in-again";
import { cn } from "@/lib/utils";
import { useCallback, useRef, useState } from "react";
import { Eye, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ShellHeaderPortal, ShellHeaderTrail } from "@/components/shell-header-slot";
import type { PreviewSurface } from "@/components/editor/preview-panel";
import { Stepper, type StepperStep } from "@/components/stepper";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useEditorContext } from "@/components/editor/editor-context";
import { editorStepState, type EditorContextData } from "@/lib/editor-context";
import { useStepParam } from "@/hooks/use-step-param";
import { scrollToTop } from "@/components/wizard-layout";

/**
 * An editor with its own phone steps (Harvest Mobile M8) behaves like a phone form below 1024px: `data-phone-form` draws every field and text button at
 * 44px (globals.css), and switches, checkboxes and radios keep their look but get a 44px tap area through an invisible ::after.
 */
const phoneTargets = "max-lg:[&_:is([role=switch],[role=checkbox],[role=radio])]:relative max-lg:[&_:is([role=switch],[role=checkbox],[role=radio])]:after:absolute max-lg:[&_:is([role=switch],[role=checkbox],[role=radio])]:after:inset-x-0 max-lg:[&_:is([role=switch],[role=checkbox],[role=radio])]:after:-inset-y-3.5 max-lg:[&_:is([role=switch],[role=checkbox],[role=radio])]:after:content-['']";
/** `attention` marks a step that needs the user's input (shown beside done and not started in the editing sidebar). */
export type EditorStep = StepperStep & { attention?: boolean };
/** What the editing sidebar shows about the item, beyond the title and steps the shell already has. */
/** The live preview (shell slice 3b): a render function over where it is shown. `close(after)` closes the sheet and then runs `after` (for example to focus a form field). */
export type LivePreview = (surface: PreviewSurface, controls: { close: (after?: () => void) => void }) => React.ReactNode;
export type EditorSidebarInfo = Pick<EditorContextData, "typeLabel" | "status" | "back" | "openPage" | "dirty">;

/**
 * Shared resource editor layout (ADR 0013 §12): steps on the left, settings in the centre, live preview on the
 * right, and always-visible actions in the header. Design follows the Eden reference editor; style is Studio Admin
 * via shared shadcn components. Without the shell's editing sidebar (flag off) the steps are the shared Stepper (`nav` layout): a scrollable bar on small
 * screens and the preview in a sheet. With `sidebar` and the shell hosting editors (shell slice 3a, behind HARVEST_SHELL_MODES) the steps move into the
 * shell's editing sidebar; below 1024px a row of numbered circles replaces them, and the in-page step list is not rendered.
 * `?step=<id>` (shell slice S8) opens that step when it is known and not locked, and the address follows every step change; pass
 * `stepParam={false}` for an editor whose steps must not be linkable. Data, saving and permissions stay with the consumer.
 * Below 1024px the scroll container reserves scroll-padding for the sticky step bar and save bar (globals.css, keyed to the step bar), so a
 * keyboard-focused field never sits under either (WCAG 2.4.11).
 */
export function EditorShell({ breadcrumb, title, status, actions, steps, current, onStep, stepsLabel, preview, livePreview, previewLabel, sidebar, stepParam = true, headerInShell = false, phoneSteps, children }: {
  breadcrumb?: React.ReactNode; title: string; status?: React.ReactNode; actions?: React.ReactNode;
  steps: readonly EditorStep[]; current: string; onStep: (id: string) => void; stepsLabel: string;
  preview?: React.ReactNode; livePreview?: LivePreview; previewLabel: string; sidebar?: EditorSidebarInfo; stepParam?: boolean;
  /** Put the title (as a breadcrumb continuation), status and actions in the app header bar instead of a header row in the page. */
  headerInShell?: boolean;
  /** Below 1024px, this editor's own step control in place of the numbered circles (the community editor's pills). */
  phoneSteps?: React.ReactNode; children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  // A step opened from the address gets focus on its heading (WizardLayout's), or on the editor title when the step has none.
  const focusStep = useCallback(() => {
    const target = root.current?.querySelector<HTMLElement>('[data-slot="wizard-heading"]') ?? root.current?.querySelector<HTMLElement>("[data-editor-heading]");
    if (!target) return;
    scrollToTop(target); target.focus({ preventScroll: true });
  }, []);
  useStepParam({ steps, current, onStep, focus: focusStep, enabled: stepParam });
  const data: EditorContextData | null = sidebar ? {
    title, typeLabel: sidebar.typeLabel, status: sidebar.status, back: sidebar.back, openPage: sidebar.openPage, dirty: sidebar.dirty, stepsLabel, current,
    steps: steps.map((step) => ({ id: step.id, label: step.label, state: editorStepState(step), badge: step.badge, ...(step.group ? { group: step.group } : {}) })),
  } : null;
  const hosted = useEditorContext(data, onStep);
  // Phones: every editor has the same row of numbered circles (form-layout21's rail); picking one goes to the step's top and focuses its heading.
  const stepControl = phoneSteps === undefined ? <Stepper layout="rail" steps={steps} current={current} label={stepsLabel} onSelect={(id) => { onStep(id); requestAnimationFrame(focusStep); }} /> : phoneSteps;
  const t = useTranslations("EditorMode");
  // Live preview (slice 3b): mounted only where it is shown: a column from 1280px, otherwise a full-screen (phone, tablet) or side (1024px+) sheet.
  const column = useMediaQuery("(min-width: 1280px)");
  const [sheetOpen, setSheetOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null), [after, setAfter] = useState<{ run: () => void } | null>(null);
  const openSheet = () => { opener.current = document.activeElement as HTMLElement | null; setSheetOpen(true); };
  const closeSheet = useCallback((then?: () => void) => { setAfter(then ? { run: then } : null); setSheetOpen(false); }, []);
  // The column replaces the sheet: a sheet left open while the viewport grows must not reopen when it shrinks again.
  if (column && sheetOpen) setSheetOpen(false);
  // `headerInShell`: the breadcrumb continuation (this item's title), the status and the actions go into the app header bar (ShellHeaderTrail), so the page starts
  // with the form; the title stays the page's (visually hidden) h1 and focus target.
  const top = (extra: React.ReactNode) => headerInShell
    ? <><ShellHeaderPortal><ShellHeaderTrail title={title} status={status} actions={<>{extra}{actions}</>} /></ShellHeaderPortal>
      <h1 tabIndex={-1} data-editor-heading className="sr-only">{title}</h1></>
    : <header className="space-y-3">
      {/* Phones: no breadcrumbs (native full-screen editor with the shell back arrow and title pill). */}
      {breadcrumb && <div className="max-lg:hidden">{breadcrumb}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3"><h1 tabIndex={-1} data-editor-heading className="truncate text-page-title font-semibold tracking-tight outline-none">{title}</h1>{status}</div>
        <div className="flex flex-wrap items-center gap-2">{extra}{actions}</div>
      </div>
    </header>;
  if (hosted && data && livePreview) return <div ref={root} className="min-w-0 space-y-6" data-editor-hosted data-editor-live-preview>
    <div className="flex items-center gap-2 lg:hidden" data-editor-phone-steps=""><div className="min-w-0 flex-1 px-2">{stepControl}</div>
      <PhoneRoundButton label={previewLabel} onClick={openSheet} data-editor-phone-preview=""><Eye aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></div>
    {top(<>
          <Button variant="outline" className="min-h-11 max-lg:hidden xl:hidden" onClick={openSheet}><Eye aria-hidden="true" />{previewLabel}</Button>
          </>)}
    <div className={cn("grid min-w-0 gap-6", preview && "xl:max-[1599px]:grid-cols-[minmax(0,1fr)_22rem] min-[1600px]:grid-cols-[minmax(0,1fr)_24rem]")}>
      <section className={cn("min-w-0 space-y-6", phoneSteps && phoneTargets)} {...(phoneSteps ? { "data-phone-form": "" } : {})}><SignInAgainArea>{children}</SignInAgainArea></section>
      {column && <aside aria-label={previewLabel} data-editor-preview className="min-w-0"><div className="sticky top-4">{livePreview("column", { close: closeSheet })}</div></aside>}
    </div>
    <Sheet open={sheetOpen && !column} onOpenChange={(open) => { if (open) openSheet(); else closeSheet(); }}>
      <SheetContent showCloseButton={false} aria-describedby={undefined} className="h-dvh w-full gap-0 p-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] sm:max-w-full lg:max-w-md"
        onCloseAutoFocus={(event) => { event.preventDefault(); if (after) { const { run } = after; setAfter(null); run(); } else opener.current?.focus(); }}>
        <SheetHeader className="flex-row items-center justify-between gap-2 border-b py-2 pr-2">
          <SheetTitle>{t("previewDraft")}</SheetTitle>
          <SheetClose asChild><Button variant="ghost" size="icon" className="size-11" aria-label={t("closePreview")}><X aria-hidden="true" /></Button></SheetClose>
        </SheetHeader>
        <div className="min-h-0 flex-1 p-4">{livePreview("sheet", { close: closeSheet })}</div>
      </SheetContent>
    </Sheet>
  </div>;
  if (hosted && data) return <div ref={root} className="min-w-0 space-y-6" data-editor-hosted>
    {top(<>
          {preview && <Sheet><SheetTrigger asChild><Button variant="outline" className="min-h-11 xl:hidden"><Eye aria-hidden="true" />{previewLabel}</Button></SheetTrigger>
            <SheetContent className="w-full overflow-y-auto sm:max-w-md"><SheetHeader><SheetTitle>{previewLabel}</SheetTitle></SheetHeader><div className="p-4">{preview}</div></SheetContent></Sheet>}
          </>)}
    {stepControl && <div className="px-2 lg:hidden" data-editor-phone-steps="">{stepControl}</div>}
    {/* Form first, preview column from 1280px (22rem, 24rem from 1600px) only when there is a preview, so an editor without one uses the full width; the steps live in the sidebar. */}
    <div className={cn("grid min-w-0 gap-6", preview && "xl:max-[1599px]:grid-cols-[minmax(0,1fr)_22rem] min-[1600px]:grid-cols-[minmax(0,1fr)_24rem]")}>
      <section className={cn("min-w-0 space-y-6", phoneSteps && phoneTargets)} {...(phoneSteps ? { "data-phone-form": "" } : {})}><SignInAgainArea>{children}</SignInAgainArea></section>
      {preview && <aside aria-label={previewLabel} data-editor-preview className="hidden min-w-0 xl:block"><div className="sticky top-4 space-y-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground" data-editor-preview-label>{previewLabel}</p>{preview}</div></aside>}
    </div>
  </div>;
  return <div ref={root} className="min-w-0 space-y-6">
    {top(<>
          {preview && <Sheet><SheetTrigger asChild><Button variant="outline" className="min-h-11 xl:hidden"><Eye aria-hidden="true" />{previewLabel}</Button></SheetTrigger>
            <SheetContent className="w-full overflow-y-auto sm:max-w-md"><SheetHeader><SheetTitle>{previewLabel}</SheetTitle></SheetHeader><div className="p-4">{preview}</div></SheetContent></Sheet>}
          </>)}
    <div className={cn("grid min-w-0 gap-6", steps.length ? cn("lg:grid-cols-[13rem_minmax(0,1fr)]", preview && "xl:grid-cols-[13rem_minmax(0,1fr)_22rem]") : preview && "xl:grid-cols-[minmax(0,1fr)_22rem]")}>
      {stepControl && <div className="px-2 lg:hidden" data-editor-phone-steps="">{stepControl}</div>}
      {steps.length > 0 && <Stepper layout="nav" steps={steps} current={current} onSelect={onStep} label={stepsLabel} className="max-lg:hidden" />}
      <section className={cn("min-w-0 space-y-6", phoneSteps && phoneTargets)} {...(phoneSteps ? { "data-phone-form": "" } : {})}><SignInAgainArea>{children}</SignInAgainArea></section>
      {preview && <aside aria-label={previewLabel} className="hidden min-w-0 xl:block"><div className="sticky top-4">{preview}</div></aside>}
    </div>
  </div>;
}
