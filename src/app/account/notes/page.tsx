import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyNotes } from "@/server/free-catalog";
import { pageSession } from "@/server/page-session";
import { serverNow } from "@/server/event-page";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { PersonalRowList } from "@/components/personal/personal-row-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** The signed-in person's private lesson notes across every course, newest first. Only they can read them; owners never can. */
export default async function MyNotes() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("MyNotes");
  const [notes, create] = await Promise.all([listMyNotes(getDb(), session.user.id), freeCreateOptions(getDb(), session.user.id)]);
  // "Recent" is a note changed in the last 30 days.
  const recentFrom = serverNow() - 30 * 86_400_000;
  // The free app's shell: the rail on desktop (Library current), the top bar and dock on phones (Library tab, Notes page).
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "notes", signedIn: true, name: session.user.name, returnTo: "/account/notes", create };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    {/* Phones: the reference's list (search, then a row per note that opens its lesson). Desktop keeps the cards. */}
    <div className="lg:hidden" data-my-notes-phone="">
      <PersonalRowList app="notes" title={t("title")} recentChips={{ label: t("filters"), all: t("all"), recent: t("recent") }} placeholder={t("searchPlaceholder")} searchLabel={t("search")}
        rows={notes.map((note) => ({ id: note.lessonId, title: note.lesson ?? note.course?.title ?? t("unavailable"), subtitle: note.course && note.lesson ? note.course.title : t("updated", { date: new Date(note.updatedAt) }),
          keywords: `${note.course?.title ?? ""} ${note.body}`, recent: new Date(note.updatedAt).getTime() >= recentFrom, href: note.course && note.lesson ? `/courses/${note.course.slug}/learn?lesson=${note.lessonId}` : "/account/notes" }))}
        empty={<EmptyState illustration="emptyFiles" title={t("empty")} description={t("emptyDescription")} />} noMatch={<EmptyState illustration="emptyFiles" size="compact" title={t("noMatch")} />} />
    </div>
    <div className="space-y-6 max-lg:hidden">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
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
