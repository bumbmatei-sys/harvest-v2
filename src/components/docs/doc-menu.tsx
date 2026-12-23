"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Archive, Check, ArchiveRestore, BadgeCheck, ChevronRight, Copy, FileInput, FilePlus2, FolderInput, FolderKanban, Globe, History, Link2, Lock, MoreHorizontal, Paperclip, Pencil, Pin, PinOff, Save, Share2, Star, Trash2, Type, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhoneDrawer } from "@/components/phone-drawer";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShareExportOptions, type ShareExportAction } from "@/components/docs/share-export";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

export type MenuAction =
  | "renameDoc" | "copyDocLink" | "favorite" | "favoriteTop" | "favoriteSidebar" | "sharePage" | "duplicateDoc" | "moveDoc" | "archiveDoc" | "trashDoc" | "toggleWiki" | "protectDoc"
  | "renamePage" | "copyPageLink" | "duplicatePage" | "archivePage" | "deletePage" | "addSubpage" | "protectPage"
  | "moveUp" | "moveDown" | "makeSubpage" | "moveOut" | "attachStorage" | "attachUpload" | "importHtml" | "importHtmlSplit" | "importMarkdown"
  | "applyTemplate" | "saveTemplate" | "history" | "share" | "pageStyles" | "relationships" | "projects";

const itemClass = "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-start text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none";
/** On a phone the fly-outs open as the drawer's second level (with a back arrow) instead of side popovers, which would not fit the screen. */
const Level = createContext<{ drawer: boolean; open: (level: { label: string; content: React.ReactNode }) => void }>({ drawer: false, open: () => undefined });
function Sub({ icon: Icon, label, children }: { icon: typeof Copy; label: string; children: React.ReactNode }) {
  const level = useContext(Level);
  const trigger = <button type="button" className={cn(itemClass, "justify-between")} onClick={level.drawer ? () => level.open({ label, content: children }) : undefined}><span className="flex items-center gap-3"><Icon className="size-4 text-muted-foreground" aria-hidden="true" />{label}</span><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></button>;
  if (level.drawer) return trigger;
  return <Popover><PopoverTrigger asChild>{trigger}</PopoverTrigger>
    <PopoverContent side="left" align="start" className="w-60 p-1" data-docs-submenu>{children}</PopoverContent></Popover>;
}

/**
 * The "..." settings menu: Entire doc and This page, with fly-outs for favourite, attach, move, import and the one Share / Export item (share with
 * admins, share on the web, destinations and file exports). Only what the person may do is shown. `variant="drawer"` is the phone menu: a round
 * button that opens the same menu in a bottom drawer, with the page tools of the desktop rail (page styles, relationships) added.
 */
export function DocMenu({ tenantId, docId, pageId, canEdit, canManage, favorite, favoritePlacement, archived, wiki, docProtected, pageProtected, onAction, onShare, publicOffered, blogOffered = false, hasProjects = false, variant = "popover" }: {
  tenantId: string; docId: string; pageId: string; canEdit: boolean; canManage: boolean; favorite: boolean; favoritePlacement: "top" | "sidebar" | null; archived: boolean; wiki: boolean; docProtected: boolean; pageProtected: boolean; publicOffered: boolean; onAction: (action: MenuAction) => void;
  onShare: (action: ShareExportAction, scope: "doc" | "page") => void; blogOffered?: boolean; hasProjects?: boolean; variant?: "popover" | "drawer";
}) {
  const t = useTranslations("Docs"), linked = useTranslations("LinkedRecords"), [open, setOpen] = useState(false), [scope, setScope] = useState("doc"), [level, setLevel] = useState<{ label: string; content: React.ReactNode } | null>(null);
  const drawer = variant === "drawer";
  const close = () => { setOpen(false); setLevel(null); };
  // Pin to Home is the document's favourite at the top of the list. Undo runs the editor's current handler, not the one from before the change.
  const shell = useTranslations("ComponentsAppShell"), latest = useRef(onAction);
  useEffect(() => { latest.current = onAction; });
  const onHome = favorite && favoritePlacement === "top";
  const pinHome = () => {
    const back: MenuAction = onHome ? "favoriteTop" : favorite ? "favoriteSidebar" : "favorite";
    run(onHome ? "favorite" : "favoriteTop");
    notify.success(shell(onHome ? "unpinnedFromHome" : "pinnedToHome"), { id: "home-pin", action: { label: shell("pinUndo"), onClick: () => latest.current(back) } });
  };
  const run = (a: MenuAction) => { close(); onAction(a); };
  const item = (a: MenuAction, Icon: typeof Copy, label: string, danger = false) => <button type="button" className={cn(itemClass, danger && "text-destructive")} onClick={() => run(a)}><Icon className={cn("size-4", danger ? "" : "text-muted-foreground")} aria-hidden="true" />{label}</button>;
  const toggle = (Icon: typeof Copy, label: string, checked: boolean, change: () => void) => <div className="flex min-h-11 items-center justify-between gap-3 px-3"><span className="flex items-center gap-3 text-sm"><Icon className="size-4 text-muted-foreground" aria-hidden="true" />{label}</span><Switch aria-label={label} checked={checked} onCheckedChange={() => { setOpen(false); change(); }} /></div>;
  const shareExport = (sc: "doc" | "page") => <Sub icon={Share2} label={t("shareExport")}><ShareExportOptions tenantId={tenantId} docId={docId} pageId={pageId} scope={sc} blogOffered={blogOffered} itemClass={itemClass} onAction={onShare} onDone={close} /></Sub>;
  const importSub = canEdit && <Sub icon={FileInput} label={t("import")}>{item("importHtml", FileInput, t("importHtml"))}{item("importHtmlSplit", FileInput, t("importHtmlSplit"))}{item("importMarkdown", FileInput, t("importMarkdown"))}</Sub>;
  const place = (a: MenuAction, label: string, on: boolean) => <button type="button" role="menuitemradio" aria-checked={on} className={cn(itemClass, on && "font-medium")} onClick={() => run(a)}><Check className={cn("size-4", on ? "" : "invisible")} aria-hidden="true" />{label}</button>;
  const favoriteSub = <Sub icon={Star} label={favorite ? t("favoriteIn", { place: t(favoritePlacement === "sidebar" ? "placeSidebar" : "placeTop") }) : t("addFavorite")}>
    {place("favoriteSidebar", t("placeSidebar"), favoritePlacement === "sidebar")}{place("favoriteTop", t("placeTop"), favoritePlacement === "top")}
    {favorite && <button type="button" className={cn(itemClass, "border-t")} onClick={() => run("favorite")}><Star className="size-4 text-muted-foreground" aria-hidden="true" />{t("removeFavorite")}</button>}</Sub>;
  const attachSub = canEdit && <Sub icon={Paperclip} label={t("attachFile")}>{item("attachUpload", Paperclip, t("uploadFile"))}{item("attachStorage", Paperclip, t("fromStorage"))}</Sub>;
  const templates = canEdit && <div className="my-1 space-y-0 border-t pt-1">{item("applyTemplate", Wand2, t("applyTemplate"))}{item("saveTemplate", Save, t("saveAsTemplate"))}</div>;
  const tabs = <Tabs value={scope} onValueChange={setScope}>
    <TabsList className={cn("grid w-full grid-cols-2", drawer && "mx-4 h-auto w-[calc(100%-2rem)] [&_[role=tab]]:min-h-11")}><TabsTrigger value="doc">{t("entireDoc")}</TabsTrigger><TabsTrigger value="page">{t("thisPage")}</TabsTrigger></TabsList>
    <TabsContent value="doc" className="mt-2 flex flex-col">
      {shareExport("doc")}
      {canEdit && item("renameDoc", Pencil, t("rename"))}
      {item("copyDocLink", Link2, t("copyLink"))}
      {hasProjects && item("projects", FolderKanban, linked("projects"))}
      {favoriteSub}
      <button type="button" className={itemClass} data-pin-home="" onClick={pinHome}>{onHome ? <PinOff className="size-4 text-muted-foreground" aria-hidden="true" /> : <Pin className="size-4 text-muted-foreground" aria-hidden="true" />}{shell(onHome ? "unpinHome" : "pinHome")}</button>
      {item("duplicateDoc", Copy, t("duplicate"))}
      {canManage && item("moveDoc", FolderInput, t("moveTo"))}
      {importSub}
      {templates}
      {canManage && <div className="my-1 border-t pt-1">{toggle(Lock, t("protectDoc"), docProtected, () => run("protectDoc"))}{publicOffered && toggle(Globe, t("publicSharing"), false, () => run("share"))}{toggle(BadgeCheck, t("markWiki"), wiki, () => run("toggleWiki"))}</div>}
      {canManage && <div className="my-1 border-t pt-1">{item("archiveDoc", archived ? ArchiveRestore : Archive, archived ? t("unarchive") : t("archive"))}{item("trashDoc", Trash2, t("delete"), true)}</div>}
    </TabsContent>
    <TabsContent value="page" className="mt-2 flex flex-col">
      {shareExport("page")}
      {canEdit && item("renamePage", Pencil, t("renamePage"))}
      {item("copyPageLink", Link2, t("copyLink"))}
      {favoriteSub}
      {attachSub}
      {canEdit && item("duplicatePage", Copy, t("duplicatePage"))}
      {canEdit && <Sub icon={FolderInput} label={t("movePage")}>{item("moveUp", FolderInput, t("moveUp"))}{item("moveDown", FolderInput, t("moveDown"))}{item("makeSubpage", FolderInput, t("makeSubpage"))}{item("moveOut", FolderInput, t("moveOut"))}</Sub>}
      {importSub}
      {drawer && <div className="my-1 border-t pt-1">{item("pageStyles", Type, t("pageStyles"))}{item("relationships", Link2, t("relationships"))}</div>}
      {templates}
      {canEdit && <div className="my-1 border-t pt-1">{item("history", History, t("showHistory"))}{toggle(Lock, t("protectPage"), pageProtected, () => run("protectPage"))}</div>}
      {canEdit && <div className="my-1 border-t pt-1">{item("addSubpage", FilePlus2, t("addSubpage"))}{item("archivePage", Archive, t("archivePage"))}{item("deletePage", Trash2, t("deletePage"), true)}</div>}
    </TabsContent>
  </Tabs>;
  const levels = { drawer, open: setLevel };
  if (drawer) return <Level.Provider value={levels}>
    <PhoneRoundButton label={t("docMenuLabel")} aria-haspopup="dialog" onClick={() => setOpen(true)} data-docs-menu-trigger=""><MoreHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
    <PhoneDrawer fit open={open} onOpenChange={(o) => (o ? setOpen(true) : close())} title={level ? level.label : t("settings")} onBack={level ? () => setLevel(null) : undefined} expandable={!level} data-docs-menu="">
      <div className="p-3 pt-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{level ? <div className="flex flex-col" data-docs-submenu>{level.content}</div> : tabs}</div>
    </PhoneDrawer>
  </Level.Provider>;
  return <Level.Provider value={levels}><Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-9" aria-label={t("docMenuLabel")}><MoreHorizontal aria-hidden="true" /></Button></PopoverTrigger>
    <PopoverContent align="end" className="w-72 p-2" data-docs-menu>
      <p className="px-3 pb-2 pt-1 font-semibold">{t("settings")}</p>
      {tabs}
    </PopoverContent>
  </Popover></Level.Provider>;
}
