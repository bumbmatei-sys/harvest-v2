import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { getNote } from "@/server/personal-notes";
import { noteEventSource } from "@/server/personal-events";
import { uuidInput } from "@/lib/contact-input";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { NoteEditor } from "@/components/notes/note-editor";
import { NotesDesktop } from "@/components/notes/notes-desktop";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** One of the person's own notes (or `new`) on a full screen. Only they can read or write it (row-level security by user). */
export default async function NotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ draft?: string; event?: string }> }) {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), { id } = await params, { draft, event } = await searchParams;
  const { note, folders } = await getNote(getDb(), session.user.id, id);
  if (id !== "new" && !note) notFound();
  // Where the note came from: an event's "Add a note" (the address), or what the saved note holds.
  const stored = note?.source as { kind?: string; id?: string } | null | undefined;
  const eventId = note ? (stored?.kind === "event" ? stored.id : undefined) : uuidInput.safeParse(event).data;
  const source = eventId ? await noteEventSource(getDb(), session.user.id, eventId) : null;
  const brand = (await getTranslations("Invitations"))("personalBrand"), t = await getTranslations("MyNotes");
  return <DiscoverFrame signedIn tab="library" brand={brand} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-0 lg:py-8">
    <h1 className="sr-only">{t("noteHeading")}</h1>
    {/* The list is read by the desktop pane itself, so a phone is not sent every note. Each "New note" is its own draft, so it gets its own editor. */}
    <NotesDesktop folders={folders} openId={note?.id} phoneEditor>
      <NoteEditor key={id === "new" ? `new-${draft ?? ""}-${source ? eventId : ""}` : id} source={source && eventId ? { id: eventId, title: source.title, href: source.href } : null} folders={folders} note={note ? { id: note.id, title: note.title, body: note.body, pinned: note.pinned, folderId: note.folderId, version: note.version } : null} />
    </NotesDesktop>
  </DiscoverFrame>;
}
