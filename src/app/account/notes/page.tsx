import { notFound } from "next/navigation";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyNotes } from "@/server/free-catalog";
import { listNotes } from "@/server/personal-notes";
import { NotesList, type NoteRow } from "@/components/notes/notes-list";
import { noteSnippet } from "@/lib/note-markdown";
import { pageSession } from "@/server/page-session";
import { serverNow } from "@/server/event-page";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** The signed-in person's private lesson notes across every course, newest first. Only they can read them; owners never can. */
export default async function MyNotes() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("MyNotes");
  const [notes, create, own] = await Promise.all([freeCatalogEnabled() ? listMyNotes(getDb(), session.user.id) : Promise.resolve([]), freeCreateOptions(getDb(), session.user.id), listNotes(getDb(), session.user.id, new URLSearchParams())]);
  // "Recent" is a note changed in the last 30 days.
  const recentFrom = serverNow() - 30 * 86_400_000;
  const folderNames = new Map(own.folders.map((folder) => [folder.id, folder.name]));
  const day = (at: Date | string) => new Date(at);
  // The person's own notes and their lesson notes together: pinned first, then the latest changed.
  const rows: NoteRow[] = [
    ...own.notes.filter((note) => note.kind === "note").map((note) => {
      const item = note as typeof note & { folderId: string | null };
      return { id: item.id, kind: "note" as const, title: item.title.trim() || noteSnippet(item.body) || t("untitled"), line: (item.folderId && folderNames.get(item.folderId)) || noteSnippet(item.body) || t("updated", { date: day(item.updatedAt) }),
        search: noteSnippet(item.body, Infinity), href: `/account/notes/${item.id}`, pinned: item.pinned, folderId: item.folderId, recent: day(item.updatedAt).getTime() >= recentFrom, at: day(item.updatedAt).getTime() };
    }),
    ...notes.map((note) => ({ id: note.lessonId, kind: "lesson" as const, title: note.lesson ?? note.course?.title ?? t("unavailable"),
      line: note.course && note.lesson ? t("lessonLine", { course: note.course.title }) : t("updated", { date: day(note.updatedAt) }), search: `${note.course?.title ?? ""} ${note.body}`,
      href: note.course && note.lesson ? `/courses/${note.course.slug}/learn?lesson=${note.lessonId}` : "/account/notes", pinned: false, folderId: null, recent: day(note.updatedAt).getTime() >= recentFrom, at: day(note.updatedAt).getTime() })),
  ].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
  // The free app's shell: the rail on desktop (Library current), the top bar and dock on phones (Library tab, Notes page).
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "notes", signedIn: true, name: session.user.name, returnTo: "/account/notes", create };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    {/* Phones: the reference's list with the person's own notes and lesson notes. */}
    <div className="lg:hidden" data-my-notes-phone=""><NotesList rows={rows} folders={own.folders} /></div>
    <div className="space-y-6 max-lg:hidden">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
        <Button asChild className="min-h-11"><Link href="/account/notes/new" prefetch={false}>{t("newNote")}</Link></Button>
      </div>
      {rows.some((row) => row.kind === "note") && <ul aria-label={t("own")} className="grid gap-4 lg:grid-cols-2">{rows.filter((row) => row.kind === "note").map((row) => <li key={row.id}>
        <Card className="h-full"><CardHeader className="space-y-1"><CardTitle><h2 className="text-base font-semibold break-words"><Link href={row.href} prefetch={false}>{row.title}</Link></h2></CardTitle>
          <p className="text-sm text-muted-foreground break-words">{row.line}</p></CardHeader></Card></li>)}</ul>}
      {notes.length === 0 ? <EmptyState illustration="emptyFiles" title={t("empty")} description={t("emptyDescription")} />
        : <ul aria-label={t("title")} className="grid gap-4 lg:grid-cols-2">{notes.map((note) => <li key={`${note.lessonId}`} data-my-note>
          <Card className="h-full gap-4"><CardHeader className="space-y-1">
            <CardTitle><h2 className="text-base font-semibold break-words">{note.lesson ?? note.course?.title ?? t("unavailable")}</h2></CardTitle>
            {note.course && note.lesson && <p className="text-sm text-muted-foreground break-words">{note.course.title}</p>}
            <p className="text-xs text-muted-foreground">{t("updated", { date: new Date(note.updatedAt) })}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="whitespace-pre-line break-words">{note.body}</p>
            {note.course && note.lesson && <Button asChild variant="outline" className="min-h-11">
              <Link href={`/courses/${note.course.slug}/learn?lesson=${note.lessonId}`} prefetch={false}>{t("open")}<span className="sr-only"> {note.lesson}</span></Link></Button>}
          </CardContent></Card></li>)}</ul>}
    </div>
  </DiscoverFrame>;
}
