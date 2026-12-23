/** Harvest-owned: the author page in the course page's look (no drawing of its own): a calm header, the person, then their courses and resources as the
 * classroom drawing's cards. Installed shadcn Avatar and Button, the shared calm cover and share dialog; no kit code. */
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalmCover } from "@/components/cards/calm-cover";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { CourseBackButton, CourseShareButton } from "./share-button";

export type AuthorCard = { href: string; slug: string; title: string; kind: "course" | "download"; cover: string | null };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");

export async function AuthorProfile({ name, line, bio, photo, link, backHref, items }: { name: string; line: string | null; bio: string | null; photo: string | null; link: string; backHref: string; items: AuthorCard[] }) {
  const t = await getTranslations("CoursePage");
  return <div className="min-w-0" data-author-page="">
    <div className="relative max-lg:-mx-4 max-lg:-mt-[calc(0.25rem+env(safe-area-inset-top))]">
      <CalmCover seed={name} className="h-44 overflow-hidden lg:h-56 lg:rounded-3xl" />
      <div className="absolute inset-x-4 top-[calc(0.75rem+env(safe-area-inset-top))] flex justify-between">
        <CourseBackButton label={t("back")} fallback={backHref} />
        <CourseShareButton round link={link} title={t("shareAuthor")} label={t("share")} />
      </div>
    </div>
    <div className="relative z-10 -mt-12 flex flex-col items-center gap-2 text-center">
      <Avatar aria-hidden="true" className="size-24 ring-4 ring-background">{photo && <AvatarImage src={photo} alt="" />}<AvatarFallback className="text-2xl">{initials(name)}</AvatarFallback></Avatar>
      <h1 className="text-2xl font-semibold tracking-tight break-words lg:text-3xl">{name}</h1>
      {line && <p className="text-muted-foreground">{line}</p>}
      {bio && <p className="max-w-prose leading-relaxed whitespace-pre-line text-pretty">{bio}</p>}
    </div>
    {items.length > 0 && <section aria-labelledby="author-items" className="mt-8">
      <h2 id="author-items" className="mb-3 text-lg font-semibold tracking-tight">{t("authorItems")}</h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-4">
        {items.map((item) => <li key={item.href} className="min-w-0"><Link href={item.href} prefetch={false} data-author-item="" className="bg-card shadow-soft block h-full overflow-hidden rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="relative block aspect-[4/3] bg-muted">{item.cover
            // eslint-disable-next-line @next/next/no-img-element -- a signed redirect from the server, not optimisable
            ? <img src={item.cover} alt="" className="absolute inset-0 size-full object-cover" />
            : <CalmCover seed={item.slug} className="absolute inset-0" />}</span>
          <span className="block space-y-1 p-3"><span className="line-clamp-2 text-sm font-medium break-words">{item.title}</span>
            <span className="block text-xs text-muted-foreground">{t(item.kind === "course" ? "course" : "resource")}</span></span>
        </Link></li>)}
      </ul>
    </section>}
  </div>;
}
