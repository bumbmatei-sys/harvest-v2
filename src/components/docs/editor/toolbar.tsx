/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): components/ui/custom/tiptap/toolbars/editor-toolbar.tsx and components/ui/custom/tiptap/toolbars/color-and-highlight.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { Fragment, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import { Toolbar as ToolbarPrimitive } from "radix-ui";
import { IndentDecrease, IndentIncrease, Plus, X, AlignCenter, Ellipsis, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Code, Code2, Columns2, Highlighter, Image as ImageIcon, Italic, Link as LinkIcon, List, ListChecks, ListCollapse, ListOrdered, Minus, Palette, Quote, Redo2, RemoveFormatting, Strikethrough, Table, Underline, Undo2, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { docColors, docHighlights, docLinkTarget, safeDocHref } from "@/lib/docs";
import { colorKeys } from "@/components/docs/editor/slash-items";
import { cn } from "@/lib/utils";

const aligns = [{ id: "left", icon: AlignLeft }, { id: "center", icon: AlignCenter }, { id: "right", icon: AlignRight }, { id: "justify", icon: AlignJustify }] as const;
const target = "size-11 lg:size-8";
function firstBlockLevel(e: Editor) {
  let level = 0, found = false;
  e.state.doc.nodesBetween(e.state.selection.from, e.state.selection.to, (node) => { if (!found && node.isTextblock) { found = true; level = node.type.name === "heading" ? Number(node.attrs.level) : 0; } return !found; });
  return level;
}

function Tool({ label, shortcut, children }: { label: string; shortcut?: string; children: React.ReactNode }) {
  return <Tooltip><TooltipTrigger asChild><ToolbarPrimitive.Button asChild>{children as React.ReactElement}</ToolbarPrimitive.Button></TooltipTrigger>
    <TooltipContent>{label}{shortcut ? <span className="ms-2 text-muted-foreground">{shortcut}</span> : null}</TooltipContent></Tooltip>;
}
/** Pressed in the toolbar: the selection fill and ring of the page pills, clear on the card in light and dark. */
const pressedLook = "aria-pressed:bg-control-selected aria-pressed:text-control-foreground aria-pressed:shadow-[inset_0_0_0_1px_var(--control-ring)]";
const Sep = () => <ToolbarPrimitive.Separator className="mx-1 h-6 w-px shrink-0 bg-border" />;

/**
 * The fixed formatting toolbar. Radix Toolbar gives one tab stop and arrow-key movement; every button is a shared Toggle, Button or DropdownMenu and names its action
 * (tooltip and accessible name). Controls sit in groups that wrap instead of running off the screen; below 1024px only the everyday group shows and the
 * rest moves into a More menu. Targets are 44px below 1024px.
 */
/** `extras`: actions another editor adds near the start of the bar, after undo and redo, so they stay in view (the blog's in-body picture), with the same look, tooltip and 44px targets. */
export type ToolbarExtra = { label: string; icon: typeof Bold; onSelect: () => void };
/**
 * `keyboard`: the phone row docked above the on-screen keyboard (founder's reference): Insert (+), text style, bold, italic, indent and outdent, undo, redo and
 * Close (hides the keyboard). The same commands, Toggle and DropdownMenu as the full bar; 44px targets; one row that scrolls sideways if it must.
 */
export function EditorToolbar({ editor, extras = [], variant = "full", onPlus, onClose, onPicture, basic = false, short = false, linkHref = safeDocHref }: { editor: Editor; extras?: readonly ToolbarExtra[]; variant?: "full" | "keyboard"; onPlus?: () => void; onClose?: () => void;
  /** The keyboard row's picture button, where the host can take one. */ onPicture?: () => void;
  /** Which addresses a link may have. */ linkHref?: (value: unknown) => string | null;
  /** The keyboard row without scrolling: indent, outdent, undo and redo sit in the list menu, and Close reads Done. */ short?: boolean;
  /** Only the formatting plain Markdown keeps (personal notes): no colours, alignment, toggle lists, tables or columns. */ basic?: boolean }) {
  const t = useTranslations("Docs.toolbar"), c = useTranslations("Docs");
  const s = useEditorState({ editor, selector: ({ editor: e }) => ({
    undo: e.can().undo(), redo: e.can().redo(), list: e.isActive("listItem") || e.isActive("taskItem"), bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"), code: e.isActive("code"),
    bullet: e.isActive("bulletList"), ordered: e.isActive("orderedList"), task: e.isActive("taskList"), details: e.isActive("details"), quote: e.isActive("blockquote"), codeBlock: e.isActive("codeBlock"),
    link: e.isActive("link"), href: (e.getAttributes("link").href as string | undefined) ?? "", table: e.isActive("table"),
    // The block the selection starts in (a selection that spans several blocks shows its first).
    level: firstBlockLevel(e),
    align: aligns.find((a) => e.isActive({ textAlign: a.id }))?.id ?? "left", color: (e.getAttributes("textStyle").color as string | undefined) ?? "", highlight: (e.getAttributes("highlight").color as string | undefined) ?? "",
  }) });
  const [href, setHref] = useState(""), [linkOpen, setLinkOpen] = useState(false), [linkRefused, setLinkRefused] = useState(false);
  const run = () => editor.chain().focus();
  /** A list or quote on an empty line keeps the marks chosen for what is typed next (Bold, then a list, stays bold). */
  const block = (command: (chain: ReturnType<typeof run>) => ReturnType<typeof run>) => {
    const { empty, $from } = editor.state.selection, marks = editor.state.storedMarks ?? (empty ? $from.marks() : null);
    command(run()).run();
    // Set afterwards: transactions appended to the command's own would drop them again.
    if (empty && marks) editor.view.dispatch(editor.state.tr.setStoredMarks(marks));
  };
  const AlignIcon = aligns.find((a) => a.id === s.align)?.icon ?? AlignLeft;
  function applyLink() {
    const safe = docLinkTarget(href, linkHref);
    // A refused address stays in the box, so nothing typed is lost.
    if (!safe) { setLinkRefused(true); return; }
    {
      // With nothing selected and no link under the cursor, the address itself becomes the linked text.
      if (editor.state.selection.empty && !editor.isActive("link")) run().insertContent({ type: "text", text: href.trim(), marks: [{ type: "link", attrs: { href: safe } }] }).run();
      else run().extendMarkRange("link").setLink({ href: safe }).run();
    }
    setLinkOpen(false); setHref("");
  }
  const toggle = (label: string, pressed: boolean, Icon: typeof Bold, action: () => void, shortcut?: string) =>
    <Tool label={label} shortcut={shortcut}><Toggle size="sm" className={pressedLook} pressed={pressed} onPressedChange={action} aria-label={label}><Icon aria-hidden="true" /></Toggle></Tool>;
  const button = (label: string, Icon: typeof Bold, action: () => void, disabled = false, shortcut?: string) =>
    <Tool label={label} shortcut={shortcut}><Button type="button" variant="ghost" size="icon" className={target} aria-label={label} disabled={disabled} onClick={action}><Icon aria-hidden="true" /></Button></Tool>;
  const check = (label: string, checked: boolean, Icon: typeof Bold, action: () => void) =>
    <DropdownMenuCheckboxItem className="min-h-11 gap-2" checked={checked} onSelect={action}><Icon aria-hidden="true" />{label}</DropdownMenuCheckboxItem>;
  const swatches = (kind: "color" | "highlight") => <DropdownMenuContent align="start" className="w-48">{swatchItems(kind)}</DropdownMenuContent>;
  function swatchItems(kind: "color" | "highlight") {
    const list = kind === "color" ? docColors : docHighlights, current = kind === "color" ? s.color : s.highlight;
    return <>
      {list.map((hex, i) => <DropdownMenuItem key={hex} className="min-h-11 gap-2" aria-current={current === hex || undefined} onSelect={() => kind === "color" ? run().setColor(hex).run() : run().setHighlight({ color: hex }).run()}>
        <span className="size-4 shrink-0 rounded-full border" style={{ background: hex }} aria-hidden="true" />{c(`colorName.${colorKeys[i]}` as "colorName.red")}</DropdownMenuItem>)}
      <DropdownMenuSeparator />
      <DropdownMenuItem className="min-h-11" onSelect={() => kind === "color" ? run().unsetColor().run() : run().unsetHighlight().run()}>{t(kind === "color" ? "noColor" : "noHighlight")}</DropdownMenuItem>
    </>;
  }
  const textStyle = <DropdownMenu><Tool label={t("textStyle")}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" className="h-11 min-w-28 justify-between gap-1 px-2 lg:h-8" aria-label={t("textStyle")}>{s.level ? t(`h${s.level}` as "h1") : t("normal")}<ChevronDown className="size-3.5" aria-hidden="true" /></Button></DropdownMenuTrigger></Tool>
        <DropdownMenuContent align="start">
          <DropdownMenuItem className="min-h-11" aria-current={s.level === 0 || undefined} onSelect={() => run().setParagraph().run()}>{t("normal")}</DropdownMenuItem>
          {[1, 2, 3, 4].map((l) => <DropdownMenuItem key={l} className="min-h-11" aria-current={s.level === l || undefined} onSelect={() => run().setHeading({ level: l as 1 }).run()}>{t(`h${l}` as "h1")}</DropdownMenuItem>)}
        </DropdownMenuContent></DropdownMenu>;
  /** Link or unlink, the same control in both rows. */
  const link = s.link
    ? <Tool label={t("unlink")}><Toggle size="sm" className={cn(target, pressedLook)} pressed aria-label={t("unlink")} onPressedChange={() => run().unsetLink().run()}><Unlink aria-hidden="true" /></Toggle></Tool>
    : <Popover open={linkOpen} onOpenChange={(open) => { setLinkOpen(open); setLinkRefused(false); }}><Tool label={t("link")} shortcut="Ctrl+K"><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className={target} aria-label={t("link")}><LinkIcon aria-hidden="true" /></Button></PopoverTrigger></Tool>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] space-y-2" collisionPadding={16} data-docs-link="" onCloseAutoFocus={(e) => { e.preventDefault(); editor.commands.focus(); }}>
        <Input className="min-h-11" value={href} placeholder={t("linkPlaceholder")} aria-label={t("linkAddress")} aria-invalid={linkRefused || undefined} onChange={(e) => { setHref(e.target.value); setLinkRefused(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } }} />
        {linkRefused && <p role="alert" className="text-destructive text-sm">{t("linkRefused")}</p>}
        <Button type="button" className="min-h-11 w-full" disabled={!href.trim()} onClick={applyLink}>{t("addLink")}</Button></PopoverContent></Popover>;
  const keep = (e: React.MouseEvent<HTMLElement>) => { if (e.currentTarget.contains(e.target as Node) && !(e.target as HTMLElement).closest("input")) e.preventDefault(); };
  if (variant === "keyboard") {
    const item = s.task ? "taskItem" : "listItem";
    return <TooltipProvider delayDuration={400}>
      <ToolbarPrimitive.Root aria-label={t("label")} data-docs-toolbar="keyboard" className={cn("flex items-center px-1 py-0.5", short && "overflow-x-auto [scrollbar-width:none] [&_button]:min-w-11")} onMouseDown={keep}>
        {/* Close stays at the right end and the rest of the row scrolls beside it. The short row's menus hold the rest, so it needs no second part. */}
        <div data-docs-keyboard-scroll={short ? undefined : ""} className={short ? "contents" : "flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-0.5 [scrollbar-width:none]"}>
        {button(t("insert"), Plus, () => onPlus?.())}
        {!short && <Sep />}
        {short ? <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" className="h-11 gap-1 px-2" aria-label={t("textStyle")}>{s.level ? t("headingShort", { level: s.level }) : t("textShort")}<ChevronDown className="size-3.5" aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" onCloseAutoFocus={(event) => { event.preventDefault(); editor.commands.focus(); }}>
            <DropdownMenuItem className="min-h-11" onSelect={() => run().setParagraph().run()}>{t("normal")}</DropdownMenuItem>
            {[1, 2, 3].map((l) => <DropdownMenuItem key={l} className="min-h-11" onSelect={() => run().setHeading({ level: l as 1 }).run()}>{t(`h${l}` as "h1")}</DropdownMenuItem>)}
          </DropdownMenuContent></DropdownMenu> : textStyle}
        {([["bold", s.bold, Bold, () => run().toggleBold().run()], ["italic", s.italic, Italic, () => run().toggleItalic().run()]] as const).map(([mark, pressed, Icon, action]) =>
          <Tool key={mark} label={t(mark)}><Toggle size="sm" className={cn(target, pressedLook)} pressed={pressed} onPressedChange={action} aria-label={t(mark)}><Icon aria-hidden="true" /></Toggle></Tool>)}
        {short ? <>
          <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className={target} aria-label={t("lists")}><List aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {check(t("bulletList"), s.bullet, List, () => block((chain) => chain.toggleBulletList()))}
              {check(t("orderedList"), s.ordered, ListOrdered, () => block((chain) => chain.toggleOrderedList()))}
              <DropdownMenuItem className="min-h-11" disabled={!s.list} onSelect={() => run().sinkListItem(item).run()}><IndentIncrease aria-hidden="true" />{t("indent")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" disabled={!s.list} onSelect={() => run().liftListItem(item).run()}><IndentDecrease aria-hidden="true" />{t("outdent")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" disabled={!s.undo} onSelect={() => run().undo().run()}><Undo2 aria-hidden="true" />{t("undo")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" disabled={!s.redo} onSelect={() => run().redo().run()}><Redo2 aria-hidden="true" />{t("redo")}</DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>
          <span className="ms-auto" />
          <Button type="button" variant="ghost" className="h-11 px-2 font-semibold text-primary" onClick={() => { editor.commands.blur(); onClose?.(); }}>{t("done")}</Button>
        </> : <>
        {link}
        {([["bulletList", s.bullet, List, () => block((chain) => chain.toggleBulletList())], ["numberedList", s.ordered, ListOrdered, () => block((chain) => chain.toggleOrderedList())],
          ["checklist", s.task, ListChecks, () => block((chain) => chain.toggleTaskList())], ["quote", s.quote, Quote, () => block((chain) => chain.toggleBlockquote())]] as const).map(([block, pressed, Icon, action]) =>
          <Tool key={block} label={t(block)}><Toggle size="sm" className={cn(target, pressedLook)} pressed={pressed} onPressedChange={action} aria-label={t(block)}><Icon aria-hidden="true" /></Toggle></Tool>)}
        {onPicture && button(t("picture"), ImageIcon, onPicture)}
        {button(t("indent"), IndentIncrease, () => run().sinkListItem(item).run(), !s.list)}
        {button(t("outdent"), IndentDecrease, () => run().liftListItem(item).run(), !s.list)}
        <Sep />
        {button(t("undo"), Undo2, () => run().undo().run(), !s.undo)}
        {button(t("redo"), Redo2, () => run().redo().run(), !s.redo)}
        </>}
        </div>
        {!short && <><Sep />{button(t("closeKeyboard"), X, () => { editor.commands.blur(); onClose?.(); })}</>}
      </ToolbarPrimitive.Root>
    </TooltipProvider>;
  }
  return <TooltipProvider delayDuration={400}>
    <ToolbarPrimitive.Root aria-label={t("label")} data-docs-toolbar className="flex flex-wrap items-center gap-0.5 px-2 py-1"
      onMouseDown={(e) => { if (e.currentTarget.contains(e.target as Node) && !(e.target as HTMLElement).closest("input")) e.preventDefault(); }}>
      {button(t("undo"), Undo2, () => run().undo().run(), !s.undo, "Ctrl+Z")}
      {button(t("redo"), Redo2, () => run().redo().run(), !s.redo, "Ctrl+Shift+Z")}
      <Sep />
      {extras.length > 0 && <>{extras.map((extra) => <Fragment key={extra.label}>{button(extra.label, extra.icon, extra.onSelect)}</Fragment>)}<Sep /></>}
      {textStyle}
      <Sep />
      {toggle(t("bold"), s.bold, Bold, () => run().toggleBold().run(), "Ctrl+B")}
      {toggle(t("italic"), s.italic, Italic, () => run().toggleItalic().run(), "Ctrl+I")}
      <div className="hidden lg:contents">
      {toggle(t("underline"), s.underline, Underline, () => run().toggleUnderline().run(), "Ctrl+U")}
      {toggle(t("strike"), s.strike, Strikethrough, () => run().toggleStrike().run())}
      {toggle(t("inlineCode"), s.code, Code, () => run().toggleCode().run(), "Ctrl+E")}
      {!basic && <>
      <DropdownMenu><Tool label={t("textColor")}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className={cn(target, "relative")} aria-label={t("textColor")}><Palette aria-hidden="true" />
        {s.color && <span className="absolute inset-x-2 bottom-1 h-0.5 rounded" style={{ background: s.color }} aria-hidden="true" />}</Button></DropdownMenuTrigger></Tool>{swatches("color")}</DropdownMenu>
      <DropdownMenu><Tool label={t("highlight")}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className={cn(target, "relative")} aria-label={t("highlight")}><Highlighter aria-hidden="true" />
        {s.highlight && <span className="absolute inset-x-2 bottom-1 h-0.5 rounded" style={{ background: s.highlight }} aria-hidden="true" />}</Button></DropdownMenuTrigger></Tool>{swatches("highlight")}</DropdownMenu>
      <DropdownMenu><Tool label={t("alignment")}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className={target} aria-label={t("alignment")}><AlignIcon aria-hidden="true" /></Button></DropdownMenuTrigger></Tool>
        <DropdownMenuContent align="start">{aligns.map((a) => <DropdownMenuItem key={a.id} className="min-h-11 gap-2" aria-current={s.align === a.id || undefined} onSelect={() => run().setTextAlign(a.id).run()}><a.icon aria-hidden="true" />{t(`align-${a.id}` as "align-left")}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
      </>}
      </div>
      <Sep />
      {toggle(t("bulletList"), s.bullet, List, () => block((chain) => chain.toggleBulletList()))}
      <div className="hidden lg:contents">
      {toggle(t("numberedList"), s.ordered, ListOrdered, () => block((chain) => chain.toggleOrderedList()))}
      {toggle(t("checklist"), s.task, ListChecks, () => block((chain) => chain.toggleTaskList()))}
      {!basic && toggle(t("toggleList"), s.details, ListCollapse, () => { if (s.details) run().unsetDetails().run(); else run().setDetails().run(); })}
      </div>
      <Sep />
      {link}
      <div className="hidden lg:contents">
      {toggle(t("quote"), s.quote, Quote, () => block((chain) => chain.toggleBlockquote()))}
      {toggle(t("codeBlock"), s.codeBlock, Code2, () => run().toggleCodeBlock().run())}
      {button(t("divider"), Minus, () => run().setHorizontalRule().run())}
      {!basic && <>
      <DropdownMenu><Tool label={t("table")}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className={target} aria-label={t("table")}><Table aria-hidden="true" /></Button></DropdownMenuTrigger></Tool>
        <DropdownMenuContent align="start">
          <DropdownMenuItem className="min-h-11" onSelect={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>{t("insertTable")}</DropdownMenuItem>
          {s.table && <><DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-11" onSelect={() => run().addRowAfter().run()}>{t("addRow")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => run().addColumnAfter().run()}>{t("addColumn")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => run().toggleHeaderRow().run()}>{t("headerRow")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => run().deleteRow().run()}>{t("deleteRow")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => run().deleteColumn().run()}>{t("deleteColumn")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => run().deleteTable().run()}>{t("deleteTable")}</DropdownMenuItem></>}
        </DropdownMenuContent></DropdownMenu>
      {button(t("columns"), Columns2, () => run().insertContent({ type: "columns", content: [{ type: "column", content: [{ type: "paragraph" }] }, { type: "column", content: [{ type: "paragraph" }] }] }).run())}
      </>}
      {button(t("clearFormatting"), RemoveFormatting, () => run().unsetAllMarks().clearNodes().run())}
      </div>
      {/* Phones: the formatting the row above leaves out, in one menu (the same commands as the desktop buttons). */}
      <DropdownMenu><Tool label={t("more")}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className={cn(target, "lg:hidden")} aria-label={t("more")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger></Tool>
        <DropdownMenuContent align="end" className="w-56">
          {check(t("underline"), s.underline, Underline, () => run().toggleUnderline().run())}
          {check(t("strike"), s.strike, Strikethrough, () => run().toggleStrike().run())}
          {check(t("inlineCode"), s.code, Code, () => run().toggleCode().run())}
          <DropdownMenuSub><DropdownMenuSubTrigger className="min-h-11 gap-2"><Palette aria-hidden="true" />{t("textColor")}</DropdownMenuSubTrigger><DropdownMenuSubContent className="w-48">{swatchItems("color")}</DropdownMenuSubContent></DropdownMenuSub>
          <DropdownMenuSub><DropdownMenuSubTrigger className="min-h-11 gap-2"><Highlighter aria-hidden="true" />{t("highlight")}</DropdownMenuSubTrigger><DropdownMenuSubContent className="w-48">{swatchItems("highlight")}</DropdownMenuSubContent></DropdownMenuSub>
          <DropdownMenuSub><DropdownMenuSubTrigger className="min-h-11 gap-2"><AlignIcon aria-hidden="true" />{t("alignment")}</DropdownMenuSubTrigger><DropdownMenuSubContent>{aligns.map((a) => <DropdownMenuItem key={a.id} className="min-h-11 gap-2" aria-current={s.align === a.id || undefined} onSelect={() => run().setTextAlign(a.id).run()}><a.icon aria-hidden="true" />{t(`align-${a.id}` as "align-left")}</DropdownMenuItem>)}</DropdownMenuSubContent></DropdownMenuSub>
          <DropdownMenuSeparator />
          {check(t("numberedList"), s.ordered, ListOrdered, () => block((chain) => chain.toggleOrderedList()))}
          {check(t("checklist"), s.task, ListChecks, () => block((chain) => chain.toggleTaskList()))}
          {check(t("toggleList"), s.details, ListCollapse, () => { if (s.details) run().unsetDetails().run(); else run().setDetails().run(); })}
          {check(t("quote"), s.quote, Quote, () => block((chain) => chain.toggleBlockquote()))}
          {check(t("codeBlock"), s.codeBlock, Code2, () => run().toggleCodeBlock().run())}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => run().setHorizontalRule().run()}><Minus aria-hidden="true" />{t("divider")}</DropdownMenuItem>
          {s.table
            ? <DropdownMenuSub><DropdownMenuSubTrigger className="min-h-11 gap-2"><Table aria-hidden="true" />{t("table")}</DropdownMenuSubTrigger><DropdownMenuSubContent>
              <DropdownMenuItem className="min-h-11" onSelect={() => run().addRowAfter().run()}>{t("addRow")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => run().addColumnAfter().run()}>{t("addColumn")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => run().toggleHeaderRow().run()}>{t("headerRow")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => run().deleteRow().run()}>{t("deleteRow")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => run().deleteColumn().run()}>{t("deleteColumn")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => run().deleteTable().run()}>{t("deleteTable")}</DropdownMenuItem>
            </DropdownMenuSubContent></DropdownMenuSub>
            : <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table aria-hidden="true" />{t("insertTable")}</DropdownMenuItem>}
          <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => run().insertContent({ type: "columns", content: [{ type: "column", content: [{ type: "paragraph" }] }, { type: "column", content: [{ type: "paragraph" }] }] }).run()}><Columns2 aria-hidden="true" />{t("columns")}</DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => run().unsetAllMarks().clearNodes().run()}><RemoveFormatting aria-hidden="true" />{t("clearFormatting")}</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
    </ToolbarPrimitive.Root>
  </TooltipProvider>;
}
