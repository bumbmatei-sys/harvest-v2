import { notFound } from "next/navigation";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { NotebookPen } from "lucide-react";
import { NotesList } from "@/components/notes/notes-list";
import { NotesDesktop } from "@/components/notes/notes-desktop";
import { loadNotes } from "./load";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { pageSession } from "@/server/page-session";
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
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("notes") }; }

/** The signed-in person's private lesson notes across every course, newest first. Only they can read them; owners never can. */
export default async function MyNotes() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("MyNotes");
  const [{ rows, folders, lessons }, create] = await Promise.all([loadNotes(session.user.id), freeCreateOptions(getDb(), session.user.id)]);
  // The free app's shell: the rail on desktop (Library current), the top bar and dock on phones (Library tab, Notes page).
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "notes", signedIn: true, name: session.user.name, returnTo: "/account/notes", create };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-8 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    {/* Phones: the reference's list with the person's own notes and lesson notes. */}
    <div className="lg:hidden" data-my-notes-phone=""><NotesList rows={rows} folders={folders} /></div>
    {/* Desktop: the list on the left; on the right the lesson notes in full until a note is opened. */}
    <NotesDesktop rows={rows} folders={folders}>
      {lessons.length === 0 ? <EmptyState icon={NotebookPen} illustration={rows.length ? undefined : "emptyNotes"} title={t(rows.length ? "choose" : "empty")} description={t(rows.length ? "chooseDescription" : "emptyDesktopDescription")} />
        : <ul aria-label={t("title")} className="grid gap-4 xl:grid-cols-2">{lessons.map((note) => <li key={`${note.lessonId}`} data-my-note>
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
    </NotesDesktop>
  </DiscoverFrame>;
}
