import { marketingOrigin } from "@/lib/site-address";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { bioChoices, getBioPage, ministryIdentity } from "@/server/link-in-bio";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { previewFacts, readMinistryDetails } from "@/server/ministry-profile";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { BioEditor } from "@/components/link-in-bio/bio-editor";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> { const t = await getTranslations("LinkInBio"); return { title: t("pageTitle") }; }

// The owner's editor. The page is created empty the first time an owner or admin opens it.
export default async function LinkInBioPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!linkInBioEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id;
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  // Speed (Phase 8, 14 Dec): the three reads start together; each runs its own access-checked transaction, as before.
  const [workspace, page, choices] = await Promise.all([getWorkspace(db, user, tenantId).catch(denied), getBioPage(db, user, tenantId).catch(denied),
    bioChoices(db, user, tenantId).catch(() => ({ communities: [], signups: [] }))]);
  if (!workspace) return <AccessState />;
  if (!page) return <AccessState />;
  // What the About and Service times blocks can show in the preview: the facts that are public, as on the page itself.
  // A draft's preview shows what publishing puts out; a published page's preview shows what that page shows.
  const read = await readMinistryDetails(db, user, tenantId).catch(() => null);
  const facts = read ? previewFacts(read, page.status) : null;
  // The same rule for the header: a published page whose ministry profile is unpublished shows nothing from Settings.
  const settingsLive = !(page.status === "published" && read && !read.published);
  // The page's header follows Settings (public facts only) until it sets its own.
  const identity = await ministryIdentity(db, user, tenantId).catch(() => null);
  const image = (field: "logo" | "cover") => identity?.settings[`${field}FileId`] ? `/api/workspaces/${tenantId}/profile/images/${field}` : null;
  const settings = { name: identity?.settings.name ?? null, bio: identity?.settings.bio ?? null, socials: identity?.settings.socials ?? [], hasLogo: identity?.hasLogo ?? false, logo: image("logo"), cover: image("cover") };
  return <BioEditor viewer={user} origin={marketingOrigin()} tenantId={tenantId} initial={page} choices={choices} ministryName={workspace.name} brandTheme={workspace.brandTheme} base="" messagesHref={`/workspaces/${tenantId}/link-in-bio/messages`} canEditDetails={can(workspace.role, "settings:write")} facts={facts} settings={settings} settingsLive={settingsLive} audience={workspace.audience} />;
}
