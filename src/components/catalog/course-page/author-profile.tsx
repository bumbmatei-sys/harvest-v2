/** Harvest-owned composition: the author page in the published page's family: the calm cover, a round sheet over it on a phone with the photo half over its
 * edge; on a computer the profile card on the left and "Courses" and "Products" in two columns beside it. Installed shadcn Avatar, the shared calm cover and
 * page cards and the share dialog; no kit code. */
import { getTranslations } from "next-intl/server";
import { CalmCover } from "@/components/cards/calm-cover";
import { MediaCard } from "@/components/cards/media-cards";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials, noPhoto } from "./no-photo";
import { CourseBackButton, CourseShareButton } from "./share-button";

export type AuthorCard = { href: string; slug: string; title: string; summary: string; kind: "course" | "download"; cover: string | null };

export async function AuthorProfile({ name, line, bio, photo, link, backHref, items }: { name: string; line: string | null; bio: string | null; photo: string | null; link: string; backHref: string; items: AuthorCard[] }) {
  const t = await getTranslations("CoursePage");
  const groups = [{ id: "courses", title: t("authorCourses"), rows: items.filter((item) => item.kind === "course") },
    { id: "products", title: t("authorProducts"), rows: items.filter((item) => item.kind !== "course") }].filter((group) => group.rows.length > 0);
  return <div className="min-w-0" data-author-page="">
    <div className="relative max-lg:-mx-4 max-lg:-mt-[calc(0.25rem+env(safe-area-inset-top))]">
      <CalmCover seed={name} className="h-48 overflow-hidden lg:h-56 lg:rounded-3xl" />
      <div className="absolute inset-x-4 top-[calc(0.75rem+env(safe-area-inset-top))] flex justify-between lg:hidden">
        <CourseBackButton label={t("back")} fallback={backHref} />
        <CourseShareButton round link={link} title={t("shareAuthor")} label={t("share")} />
      </div>
    </div>
    <div className="relative z-10 grid gap-8 max-lg:-mx-4 max-lg:-mt-6 max-lg:rounded-t-3xl max-lg:bg-background max-lg:px-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-8 lg:px-6">
      <header className="relative flex flex-col items-center gap-2 text-center max-lg:pt-14 lg:bg-card lg:shadow-soft lg:-mt-10 lg:self-start lg:rounded-2xl lg:px-5 lg:pt-16 lg:pb-5" data-author-profile="">
        <Avatar aria-hidden="true" className="absolute -top-12 left-1/2 size-24 -translate-x-1/2 ring-4 ring-background lg:ring-card">{photo && <AvatarImage src={photo} alt="" />}<AvatarFallback className={`${noPhoto} text-2xl`}>{initials(name)}</AvatarFallback></Avatar>
        <h1 className="text-2xl font-semibold tracking-tight break-words">{name}</h1>
        {line && <p className="text-muted-foreground">{line}</p>}
        {bio && <p className="max-w-prose leading-relaxed whitespace-pre-line text-pretty">{bio}</p>}
        <div className="mt-2 w-40 max-lg:hidden"><CourseShareButton link={link} title={t("shareAuthor")} label={t("share")} /></div>
      </header>
      <div className="min-w-0 space-y-8 lg:pt-6">
        {groups.map((group) => <section key={group.id} aria-labelledby={`author-${group.id}`} data-author-group={group.id}>
          <h2 id={`author-${group.id}`} className="mb-3 text-lg font-semibold tracking-tight">{group.title}</h2>
          <ul className="grid gap-3 md:grid-cols-2 lg:gap-4">
            {group.rows.map((item) => <li key={item.href} className="min-w-0" data-author-item="">
              <MediaCard seed={item.slug} picture={item.cover} title={item.title} line={item.summary || undefined} link={{ href: item.href }} />
            </li>)}
          </ul>
        </section>)}
      </div>
    </div>
  </div>;
}
