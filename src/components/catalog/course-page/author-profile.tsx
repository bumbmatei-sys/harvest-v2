/** Harvest-owned composition: the author page (founder's notes of 23 Dec): a profile header, then "Courses" and "Products" as the shared page cards; on a
 * computer the profile stands left of two columns of cards. Installed shadcn Avatar and Button, `cards/media-cards` and the share dialog; no kit code. */
import { getTranslations } from "next-intl/server";
import { MediaCard } from "@/components/cards/media-cards";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { CourseBackButton, CourseShareButton } from "./share-button";

export type AuthorCard = { href: string; slug: string; title: string; summary: string; kind: "course" | "download"; cover: string | null };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");

export async function AuthorProfile({ name, line, bio, photo, link, backHref, items }: { name: string; line: string | null; bio: string | null; photo: string | null; link: string; backHref: string; items: AuthorCard[] }) {
  const t = await getTranslations("CoursePage");
  const groups = [{ id: "courses", title: t("authorCourses"), rows: items.filter((item) => item.kind === "course") },
    { id: "products", title: t("authorProducts"), rows: items.filter((item) => item.kind !== "course") }].filter((group) => group.rows.length > 0);
  return <div className="min-w-0" data-author-page="">
    <div className="pt-[calc(0.5rem+env(safe-area-inset-top))] lg:hidden"><CourseBackButton label={t("back")} fallback={backHref} /></div>
    <div className="mx-auto grid max-w-5xl gap-8 max-lg:pt-2 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10">
      <header className="flex flex-col items-center gap-2 text-center lg:sticky lg:top-6 lg:self-start">
        <Avatar aria-hidden="true" className="size-24">{photo && <AvatarImage src={photo} alt="" />}<AvatarFallback className="bg-accent-sage-soft text-2xl font-semibold text-accent-sage">{initials(name)}</AvatarFallback></Avatar>
        <h1 className="text-2xl font-semibold tracking-tight break-words">{name}</h1>
        {line && <p className="text-muted-foreground">{line}</p>}
        {bio && <p className="max-w-prose leading-relaxed whitespace-pre-line text-pretty">{bio}</p>}
        <div className="mt-2 w-40"><CourseShareButton link={link} title={t("shareAuthor")} label={t("share")} /></div>
      </header>
      <div className="min-w-0 space-y-8">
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
