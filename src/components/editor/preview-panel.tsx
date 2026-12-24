"use client";
import { useEffect, useRef, useState } from "react";
import { Monitor, Pencil, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import type { PreviewDevice, PreviewViewer } from "@/lib/editor-preview";

export type PreviewSurface = "column" | "sheet";
export type PreviewFrameContext = { device: PreviewDevice; /** The frame is the viewport (phone and tablet sheet): no bezel, no device choice. */ bare: boolean };
const focusable = "a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex='-1']), [contenteditable]";

/**
 * The editor's preview: one row of controls (tabs, view-as, phone or computer, a keyboard "Edit this" list) over what the module draws from plain
 * data; nothing here fetches or sends. The content sits in the same document; its clicks are swallowed (never navigate, submit or toggle) and its
 * controls are taken out of the tab order, so the form stays the only place to act. A click on an element that carries `data-preview-field` is
 * reported through `onEdit` (click-to-field).
 */
export function EditorPreviewPanel({ surface, frameLabel, tabs, tab, onTab, viewer, onViewer, fields, onEdit, highlight = null, children }: {
  surface: PreviewSurface; frameLabel: string; tabs: { id: string; label: string }[]; tab: string; onTab: (id: string) => void;
  viewer: PreviewViewer; onViewer: (viewer: PreviewViewer) => void; fields: { id: string; label: string }[]; onEdit: (field: string) => void;
  highlight?: string | null; children: (frame: PreviewFrameContext) => React.ReactNode;
}) {
  const t = useTranslations("EditorMode");
  const [device, setDevice] = useState<PreviewDevice>("phone");
  const compact = useMediaQuery("(max-width: 1023px)");
  const bare = surface === "sheet" && compact;
  const fill = surface === "sheet";
  const picked = useRef<string | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const effective: PreviewDevice = bare ? "phone" : device;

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
    <Tabs value={tab} onValueChange={onTab} className={cn("gap-3", fill && "min-h-0 flex-1")}>
      {/* One size for every control in the row: 44px below a computer's width, 36px from it. */}
      <div className="flex flex-wrap items-center justify-center gap-1 [&_[data-slot=tabs-list]]:!my-0 [&_[data-slot=tabs-list]]:!h-11 lg:[&_[data-slot=tabs-list]]:!h-9 [&_[role=tab]]:!my-0 [&_[role=tab]]:!h-11 [&_[role=tab]]:!py-0 [&_[role=tab]]:text-xs lg:[&_[role=tab]]:!h-9 [&_[data-slot=tabs-trigger-pill]]:!px-2.5 [&_[role=radio]]:!h-11 [&_[role=radio]]:rounded-full [&_[role=radio]]:text-xs lg:[&_[role=radio]]:!h-9" data-editor-preview-controls>
        <TabsList aria-label={t("previewTabs")}>
          {tabs.map((item) => <TabsTrigger key={item.id} value={item.id}>{item.label}</TabsTrigger>)}
        </TabsList>
        <ToggleGroup type="single" variant="outline" size="sm" value={viewer} aria-label={t("viewAs")} onValueChange={(value) => { if (value) onViewer(value as PreviewViewer); }}>
          <ToggleGroupItem value="visitor" className="px-2">{t("visitor")}</ToggleGroupItem>
          <ToggleGroupItem value="member" className="px-2">{t("member")}</ToggleGroupItem>
        </ToggleGroup>
        {!bare && <ToggleGroup type="single" variant="outline" size="sm" value={device} aria-label={t("device")} onValueChange={(value) => { if (value) setDevice(value as PreviewDevice); }}>
          <ToggleGroupItem value="phone" aria-label={t("phone")} className="px-2"><Smartphone aria-hidden="true" /></ToggleGroupItem>
          <ToggleGroupItem value="desktop" aria-label={t("desktop")} className="px-2"><Monitor aria-hidden="true" /></ToggleGroupItem>
        </ToggleGroup>}
        {fields.length > 0 && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label={t("editThis")} title={t("editThis")} className="size-11 rounded-full lg:size-9"><Pencil aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" onCloseAutoFocus={(event) => { const field = picked.current; if (!field) return; picked.current = null; event.preventDefault(); onEdit(field); }}>
            {fields.map((field) => <DropdownMenuItem key={field.id} className="min-h-11 lg:min-h-8" onSelect={() => { picked.current = field.id; }}>{field.label}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
      <TabsContent value={tab} tabIndex={-1} className={cn("mt-0", fill && "flex min-h-0 flex-col")}>
        <div data-device={effective} className={cn(fill && "min-h-0 flex-1 overflow-y-auto")}>
          <div ref={region} role="region" aria-label={frameLabel} tabIndex={0} data-editor-preview-frame onClickCapture={swallow} onSubmitCapture={(e) => e.preventDefault()}
            className={cn("mx-auto w-full rounded-[32px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", effective === "desktop" ? "max-w-2xl [&_[data-preview-card]]:max-w-full" : "max-w-[344px]",
              "[&_[data-preview-field]]:cursor-pointer [&_[data-preview-field]]:rounded-md [&_[data-preview-field]]:transition-shadow hover:[&_[data-preview-field]]:ring-2 hover:[&_[data-preview-field]]:ring-ring/60",
              "[&_[data-preview-active]]:ring-2 [&_[data-preview-active]]:ring-ring [&_[data-preview-active]]:ring-offset-2 [&_[data-preview-active]]:ring-offset-background motion-reduce:[&_[data-preview-field]]:transition-none")}>
            {children(frame)}
          </div>
        </div>
      </TabsContent>
    </Tabs>
  </div>;
}
