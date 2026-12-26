import type { Metadata } from "next";
import { editorFacts } from "@/server/link-in-bio-facts";
import { liveSettings } from "@/lib/link-in-bio-settings";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { givingStandingFor, listGivingMethods } from "@/server/ways-to-give";
import { waysToGiveEnabled } from "@/server/ways-to-give-mode";
import { lookupPublicBio, peekBioHandle } from "@/server/link-in-bio";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import type { BioView } from "@/lib/link-in-bio";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { WaysToGiveManager } from "@/components/giving/ways-to-give-manager";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> { const t = await getTranslations("WaysToGive"); return { title: t("title") }; }

// Operations > Giving > Ways to give. Owners and admins (a collaborator with Giving at manage); everyone else gets the access state.
export default async function WaysToGivePage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!waysToGiveEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id;
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace) return <AccessState />;
  const methods = await listGivingMethods(db, user, tenantId).catch(denied);
  if (!methods) return <AccessState />;
  const standing = await givingStandingFor(db, user, tenantId);
  // The computer's preview: the published page's own head where there is one, else the ministry's name alone.
  const own = await peekBioHandle(db, user, tenantId).catch(denied), handle = own?.handle ?? null;
  const published = handle ? await lookupPublicBio(db, handle) : null;
  // Before the page is published the preview takes the picture and cover from Settings, as the page editor does.
  const taken = await editorFacts(db, user, tenantId, published ? "published" : "draft"), live = liveSettings(taken.settings, taken.settingsLive);
  const view: BioView = published ?? { handle: handle ?? tenantId, ministryName: workspace.name, name: workspace.name, bio: "", tabs: [], layout: "single",
    showCover: true, photoAlign: "center", iconStyle: "outline", hasPhoto: false, hasCover: false, scheme: "auto", buttons: "filled", brandTheme: null, socials: [] };
  return <WaysToGiveManager tenantId={tenantId} ministryName={workspace.name} initial={methods} standing={standing} page={{ view, handle: handle ?? tenantId, photoFileId: own?.photoFileId ?? null, coverFileId: own?.coverFileId ?? null, follows: churchDirectoryListingEnabled(), logo: live.logo, cover: live.cover }} />;
}
