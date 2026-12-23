import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronRight, Landmark, Link2, Newspaper, type LucideIcon } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { ministryIdentity } from "@/server/link-in-bio";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { blogEnabled } from "@/server/blog-mode";
import { readMinistryDetails } from "@/server/ministry-profile";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { bioPath } from "@/lib/link-in-bio";
import { AccessState } from "@/components/access-state";
import { StatusBadge } from "@/components/status-badge";
import type { StatusTone } from "@/lib/status-tone";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("PublishPages"))("title") }; }

type Row = { id: string; icon: LucideIcon; title: string; detail?: string; href: string; state?: { label: string; tone: StatusTone } };

// Publish > Pages (U05-06): the ministry's public pages in one list, each with its state and the way to edit it. A read that creates nothing.
export default async function PublishPagesPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!linkInBioEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "bio:manage")) return <AccessState />;
  const staff = workspace.role === "owner" || workspace.role === "admin";
  const [t, bio, profile] = await Promise.all([getTranslations("PublishPages"), ministryIdentity(db, user, tenantId).catch(denied),
    staff ? readMinistryDetails(db, user, tenantId).catch(denied) : null]);
  const root = `/workspaces/${tenantId}`;
  const state = (published: boolean, unlisted = false) => published ? { label: t(unlisted ? "unlisted" : "published"), tone: "success" as const } : { label: t("draft"), tone: "pending" as const };
  const church = workspace.audience === "church";
  const rows: Row[] = [
    { id: "yourPage", icon: Link2, title: t("yourPage"), detail: bio ? bioPath(bio.handle) : undefined, href: `${root}/link-in-bio`, state: state(bio?.status === "published", bio?.visibility === "unlisted") },
    // The profile is edited and published in Settings, by owners and admins.
    ...(profile ? [{ id: "profile", icon: Landmark, title: t(church ? "churchProfile" : "ministryProfile"), href: `${root}/pages?settings=ministry/${church ? "church" : "public"}`, state: state(profile.published) }] : []),
    ...(blogEnabled() && can(workspace.role, "blog:manage") ? [{ id: "articles", icon: Newspaper, title: t("articles"), href: `${root}/blog` }] : []),
  ];
  return <div className="mx-auto w-full min-w-0 max-w-2xl" data-publish-pages="">
    <h1 className="text-page-title mb-6 font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
    <ul className="m-0 flex list-none flex-col gap-3 p-0">{rows.map((row) => <li key={row.id}><Item variant="outline" asChild className="min-h-16 bg-card shadow-soft">
      <Link href={row.href} prefetch={false} data-publish-page={row.id}>
        <ItemMedia variant="icon"><row.icon aria-hidden="true" /></ItemMedia>
        <ItemContent className="min-w-0"><ItemTitle>{row.title}</ItemTitle>{row.detail && <ItemDescription className="truncate" dir="ltr">{row.detail}</ItemDescription>}</ItemContent>
        <ItemActions>{row.state && <StatusBadge tone={row.state.tone} label={row.state.label} dot />}<ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" /></ItemActions>
      </Link>
    </Item></li>)}</ul>
  </div>;
}
