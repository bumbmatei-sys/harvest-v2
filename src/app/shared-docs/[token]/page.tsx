import "@/components/docs/docs-prose.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { SharedDocActions, SharedDocMenu } from "@/components/docs/shared-doc-actions";
import { FollowSystemTheme } from "@/components/theme-controls";
import { getDb } from "@/db/client";
import { docToHtml } from "@/lib/docs-convert";
import { readPublicDoc } from "@/server/docs-sharing";
import { AccessError } from "@/server/permissions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

// A publicly shared doc, read-only, no session. It exists only where the non-production gate allows public links; anywhere else the address answers 404.
export default async function SharedDocPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ page?: string }> }) {
  const { token } = await params, { page } = await searchParams;
  const doc = await readPublicDoc(getDb(), token).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!doc) notFound();
  const t = await getTranslations("Docs"), format = await getFormatter();
  const current = doc.pages.find((p) => p.id === page) ?? doc.pages.filter((p) => p.parentId === null)[0] ?? doc.pages[0];
  const initials = doc.ministry.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toLocaleUpperCase()).join("");
  // Checks read as circles and cannot be changed: the stored marks become a picture with its own words.
  const html = current ? docToHtml(current.content).replace(/(<li data-type="taskItem" data-checked="(true|false)">)[\u2610\u2611] /g,
    (_, open: string, done: string) => `${open}<span class="shared-check" role="img" aria-label="${t(done === "true" ? "sharedDone" : "sharedNotDone")}"></span>`) : "";
  return <div className="min-h-dvh bg-[var(--hv-header)] print:bg-transparent">
    <header className="mx-auto flex max-w-3xl items-center gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-10 print:hidden">
      {initials && <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{initials}</span>}
      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{doc.ministry}</p><p className="text-xs text-muted-foreground">{t("sharedWithYou")}</p></div>
      <SharedDocMenu />
    </header>
    <main className="relative mx-auto -mt-6 min-h-[calc(100dvh-4rem)] max-w-3xl rounded-t-3xl bg-background px-5 pt-6 pb-32 lg:px-10 print:mt-0 print:p-0" data-shared-doc="">
      <h1 className="text-3xl font-bold tracking-tight text-balance break-words">{current?.title || doc.title || t("untitled")}</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">{t("sharedChanged", { date: format.dateTime(new Date(doc.changedAt), { day: "numeric", month: "long" }) })}</p>
      {current && <div className="docs-prose shared-doc-prose" dangerouslySetInnerHTML={{ __html: html }} />}
    </main>
    <div className="fixed inset-x-0 bottom-0 print:hidden">
      <div className="mx-auto flex max-w-3xl gap-3 bg-background/95 backdrop-blur-md px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <SharedDocActions pages={doc.pages.map(({ id, title }) => ({ id, title }))} current={current?.id ?? ""} />
      </div>
    </div>
    <FollowSystemTheme />
  </div>;
}
