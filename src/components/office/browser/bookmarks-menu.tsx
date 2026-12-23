/** Derived from Shadcn UI Kit item dashboard-dropdown2 (premium), registry retrieved 2026-12-11, approved 2026-12-03 (Harvest Mobile M3; reuse for the Office browser approved 2026-12-11). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { BookmarkIcon, BookmarkXIcon, EllipsisIcon, PencilIcon, Trash2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PhoneDrawer } from "@/components/phone-drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { bookmarkTitleMax, browserHost, type Bookmark } from "@/lib/office/browser";
import { TabFavicon } from "./browser-tabs";
import { DrawerClose } from "./drawer-close";

/**
 * The person's bookmarks: dashboard-dropdown2's popover (heading with a count badge, divided rows, empty state) with one row per bookmark (the site's
 * icon, title over host). A row opens the bookmark in the current tab; its More menu renames (in place) or removes it.
 */
export function BookmarksMenu({ bookmarks, onOpen, onRename, onRemove, triggerClassName }: {
  bookmarks: Bookmark[]; onOpen: (bookmark: Bookmark) => void; onRename: (bookmark: Bookmark, title: string) => Promise<boolean>; onRemove: (bookmark: Bookmark) => void;
  triggerClassName?: string;
}) {
  const t = useTranslations("OfficeBrowser");
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<string | null>(null);

  const phone = useIsMobile();
  const change = (next: boolean) => { setOpen(next); if (!next) setEditing(null); };
  const trigger = <Button variant="outline" size="icon" className={triggerClassName} aria-label={t("bookmarks")} data-testid="browser-bookmarks" {...(phone ? { onClick: () => change(true), "aria-haspopup": "dialog" as const, "aria-expanded": open } : {})}>
    <BookmarkIcon aria-hidden="true" />
  </Button>;
  const list = bookmarks.length === 0 ? (
    <Empty className="gap-3 border-0 p-8">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BookmarkXIcon />
        </EmptyMedia>
        <EmptyTitle className="text-base">
          {t("noBookmarks")}
        </EmptyTitle>
        <EmptyDescription>
          {t("noBookmarksHint")}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  ) : (
    <ul className="divide-y">
      {bookmarks.map((bookmark) => editing === bookmark.id
        ? <RenameRow key={bookmark.id} bookmark={bookmark} onDone={() => setEditing(null)} onRename={onRename} />
        : <BookmarkRow key={bookmark.id} bookmark={bookmark} onOpen={() => { change(false); onOpen(bookmark); }} onRename={() => setEditing(bookmark.id)} onRemove={() => onRemove(bookmark)} />)}
    </ul>
  );

  // Phones: the shared drawer, like the tab switcher.
  if (phone) return <>
    {trigger}
    <PhoneDrawer open={open} onOpenChange={change} title={t("bookmarks")} trailing={<DrawerClose onClose={() => change(false)} />} className="h-[80dvh] max-h-[80dvh]" data-testid="browser-bookmarks-menu">{list}</PhoneDrawer>
  </>;
  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-96 max-w-[calc(100vw-2rem)] gap-0 overflow-hidden p-0" data-testid="browser-bookmarks-menu">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="font-heading text-base font-semibold">
              {t("bookmarks")}
            </h2>
            {bookmarks.length > 0 && (
              <Badge variant="secondary" className="tabular-nums">
                {t("bookmarkCount", { count: bookmarks.length })}
              </Badge>
            )}
          </div>
        </div>
        <div className="max-h-[380px] overflow-y-auto border-t">{list}</div>
      </PopoverContent>
    </Popover>
  );
}

function BookmarkRow({ bookmark, onOpen, onRename, onRemove }: { bookmark: Bookmark; onOpen: () => void; onRename: () => void; onRemove: () => void }) {
  const t = useTranslations("OfficeBrowser");
  return (
    <li className="group/row hover:bg-muted/50 relative flex items-center gap-1 pe-2 transition-colors" data-testid="browser-bookmark">
      <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={onOpen}
        aria-label={t("openBookmark", { title: bookmark.title })}>
        <div className="bg-muted text-foreground flex size-9 shrink-0 items-center justify-center rounded-full border">
          <TabFavicon address={bookmark.url} />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-foreground truncate text-sm font-medium" data-testid="browser-bookmark-title">{bookmark.title}</p>
          <p className="text-muted-foreground truncate text-xs">{browserHost(bookmark.url)}</p>
        </div>
      </button>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="text-muted-foreground max-lg:size-11" aria-label={t("bookmarkActions", { title: bookmark.title })} data-testid="browser-bookmark-more">
            <EllipsisIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onSelect={onRename}><PencilIcon aria-hidden="true" />{t("rename")}</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={onRemove}><Trash2Icon aria-hidden="true" />{t("remove")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function RenameRow({ bookmark, onRename, onDone }: { bookmark: Bookmark; onRename: (bookmark: Bookmark, title: string) => Promise<boolean>; onDone: () => void }) {
  const t = useTranslations("OfficeBrowser");
  const [title, setTitle] = React.useState(bookmark.title), [busy, setBusy] = React.useState(false);
  const clean = title.trim();
  return (
    <li className="px-4 py-3">
      <form className="flex flex-wrap items-center gap-2" onSubmit={async (event) => {
        event.preventDefault();
        if (!clean || busy) return;
        setBusy(true);
        const saved = await onRename(bookmark, clean);
        setBusy(false);
        if (saved) onDone();
      }}>
        <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={bookmarkTitleMax} aria-label={t("renameLabel")} autoFocus className="min-w-0 flex-1 basis-40 max-lg:h-11" data-testid="browser-bookmark-rename" />
        <Button type="submit" size="sm" disabled={!clean || busy} className="max-lg:h-11">{t("save")}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone} className="max-lg:h-11">{t("cancel")}</Button>
      </form>
    </li>
  );
}
