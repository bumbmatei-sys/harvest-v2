import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccessState } from "@/components/access-state";
import { PhoneListHead } from "@/components/phone-nav/phone-list-head";
import { servingPageLink } from "@/lib/site-address";
import { MinisterDirectory } from "@/components/ministers/minister-directory";
import { getDb } from "@/db/client";
import { uuidInput } from "@/lib/contact-input";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { getWorkspace } from "@/server/workspaces";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Ministers"))("title") }; }

/** Ministers for this ministry: public profiles, plus "churches only" ones when it is a verified, listed church. With a private shortlist. */
export default async function WorkspaceMinisters({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!ministerDirectoryEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "contacts:read")) return <AccessState />;
  const t = await getTranslations("Ministers");
  return <PhoneListHead className="mx-auto w-full max-w-5xl space-y-4">
    <h1 className="text-2xl font-semibold max-lg:sr-only">{t("title")}</h1>
    <MinisterDirectory base={`/api/workspaces/${tenantId}/ministers`} canShortlist={can(workspace.role, "contacts:write")} serving={can(workspace.role, "volunteers:manage") ? { tenantId, link: servingPageLink() } : undefined} signInHref="/sign-in" fill="lg:-mb-6 lg:min-h-[calc(100dvh-8.75rem)]" />
  </PhoneListHead>;
}
