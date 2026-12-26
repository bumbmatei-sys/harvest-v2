"use client";
import { useEffect, useRef } from "react";
import { Ellipsis, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import type { PreviewDevice, PreviewViewer } from "@/lib/editor-preview";

export type PreviewSurface = "column" | "sheet";
export type PreviewFrameContext = { device: PreviewDevice; /** The frame is the viewport (phone and tablet sheet): no bezel, no device choice. */ bare: boolean };
const focusable = "a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex='-1']), [contenteditable]";

/** What the preview shows besides who is looking: the page, the width and "Edit this". It lives in a ••• menu, so only one thing above the preview looks chosen. */
export type PreviewOptions = { tabs: { id: string; label: string }[]; tab: string; onTab: (id: string) => void;
  /** Absent where the frame is the screen itself (a phone). */ device?: PreviewDevice; onDevice?: (device: PreviewDevice) => void;
  fields: { id: string; label: string }[]; onEdit: (field: string) => void };

/** The items, for the preview's own ••• or the editor's. `onCloseAutoFocus` belongs on the menu's content: the chosen field takes the focus. */
export function usePreviewMenu({ tabs, tab, onTab, device, onDevice, fields, onEdit }: PreviewOptions) {
  const t = useTranslations("EditorMode"), picked = useRef<string | null>(null);
  const items = <>
    <DropdownMenuLabel className="text-xs text-muted-foreground">{t("previewTabs")}</DropdownMenuLabel>
    <DropdownMenuRadioGroup value={tab} onValueChange={onTab}>{tabs.map((item) => <DropdownMenuRadioItem key={item.id} value={item.id} className="min-h-11 lg:min-h-9">{item.label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
    {device && onDevice && <><DropdownMenuSeparator /><DropdownMenuRadioGroup aria-label={t("device")} value={device} onValueChange={(value) => onDevice(value as PreviewDevice)}>
      {(["phone", "desktop"] as const).map((value) => <DropdownMenuRadioItem key={value} value={value} className="min-h-11 lg:min-h-9">{t(value)}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup></>}
    {fields.length > 0 && <><DropdownMenuSeparator /><DropdownMenuSub><DropdownMenuSubTrigger className="min-h-11 lg:min-h-9"><Pencil aria-hidden="true" />{t("editThis")}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>{fields.map((field) => <DropdownMenuItem key={field.id} className="min-h-11 lg:min-h-8" onSelect={() => { picked.current = field.id; }}>{field.label}</DropdownMenuItem>)}</DropdownMenuSubContent></DropdownMenuSub></>}
  </>;
  function onCloseAutoFocus(event: Event) { const field = picked.current; if (!field) return; picked.current = null; event.preventDefault(); onEdit(field); }
  return { items, onCloseAutoFocus };
}

/**
 * The editor's preview: who is looking above it, and what the module draws from plain data; nothing here fetches or sends. On a phone or tablet
 * sheet the rest of the choices sit in a ••• beside it (on a computer the editor's own ••• has them). The content sits in the same document; its
 * clicks are swallowed (never navigate, submit or toggle) and its controls are taken out of the tab order, so the form stays the only place to act.
 * A click on an element that carries `data-preview-field` is reported through `onEdit` (click-to-field).
 */
export function EditorPreviewPanel({ surface, frameLabel, viewer, onViewer, options, highlight = null, children }: {
  surface: PreviewSurface; frameLabel: string; viewer: PreviewViewer; onViewer: (viewer: PreviewViewer) => void; options: PreviewOptions;
  highlight?: string | null; children: (frame: PreviewFrameContext) => React.ReactNode;
}) {
  const t = useTranslations("EditorMode");
  const compact = useMediaQuery("(max-width: 1023px)");
  const bare = surface === "sheet" && compact;
  const fill = surface === "sheet";
  const menu = usePreviewMenu(bare ? { ...options, device: undefined } : options);
  const region = useRef<HTMLDivElement>(null);
  const effective: PreviewDevice = bare ? "phone" : options.device ?? "phone";
  const { onEdit } = options;
  // The content is a picture of the page: nothing inside it can take focus.
  useEffect(() => {
    const node = region.current;
    if (!node) return;
    const park = () => node.querySelectorAll<HTMLElement>(focusable).forEach((el) => { if (el !== node && el.getAttribute("tabindex") !== "-1") el.setAttribute("tabindex", "-1"); });
    park();
    const observer = new MutationObserver(park);
    observer.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ["tabindex"] });
    return () => observer.disconnect();
  });
  // Focusing a field in the form highlights its element here.
  useEffect(() => {
    region.current?.querySelectorAll<HTMLElement>("[data-preview-field]").forEach((el) => el.toggleAttribute("data-preview-active", el.dataset.previewField === highlight));
  });

  function swallow(event: React.MouseEvent) {
    event.preventDefault(); event.stopPropagation();
    const field = (event.target as HTMLElement).closest<HTMLElement>("[data-preview-field]")?.dataset.previewField;
    if (field) onEdit(field);
  }
  const frame: PreviewFrameContext = { device: effective, bare };
  return <div data-editor-preview-panel data-surface={surface} className={cn("flex min-w-0 flex-col gap-3", fill && "h-full min-h-0")}>
    <div className="flex items-center justify-center gap-1" data-editor-preview-controls>
      <ToggleGroup type="single" size="sm" value={viewer} aria-label={t("viewAs")} onValueChange={(value) => { if (value) onViewer(value as PreviewViewer); }} className="[&_[role=radio]]:rounded-full [&_[role=radio]]:px-4 [&_[role=radio][data-state=on]]:bg-card [&_[role=radio][data-state=on]]:shadow-soft">
        <ToggleGroupItem value="visitor">{t("visitor")}</ToggleGroupItem>
        <ToggleGroupItem value="member">{t("member")}</ToggleGroupItem>
      </ToggleGroup>
      {surface === "sheet" && <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={t("previewOptions")} className="size-11 rounded-full"><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52" onCloseAutoFocus={menu.onCloseAutoFocus}>{menu.items}</DropdownMenuContent>
      </DropdownMenu>}
    </div>
    <div data-device={effective} data-preview-tab={options.tab} className={cn(fill && "min-h-0 flex-1 overflow-y-auto")}>
          <div ref={region} role="region" aria-label={frameLabel} tabIndex={0} data-editor-preview-frame onClickCapture={swallow} onSubmitCapture={(e) => e.preventDefault()}
            className={cn("mx-auto w-full rounded-[32px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", effective === "desktop" ? "max-w-2xl [&_[data-preview-card]]:max-w-full" : "max-w-[344px]",
              "[&_[data-preview-field]]:cursor-pointer [&_[data-preview-field]]:rounded-md [&_[data-preview-field]]:transition-shadow hover:[&_[data-preview-field]]:ring-2 hover:[&_[data-preview-field]]:ring-ring/60",
              "[&_[data-preview-active]]:ring-2 [&_[data-preview-active]]:ring-ring [&_[data-preview-active]]:ring-offset-2 [&_[data-preview-active]]:ring-offset-background motion-reduce:[&_[data-preview-field]]:transition-none")}>
            {children(frame)}
          </div>
    </div>
  </div>;
}
