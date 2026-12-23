/** Harvest-owned: the data of the Store's three start steps, drawn by the kit-derived StoreChecklist. Shared by the Dashboard and the empty product list. */
import { getTranslations } from "next-intl/server";
import { StoreChecklist, type StoreStep } from "@/components/store/store-checklist";
import { getDb } from "@/db/client";
import { navEntries, visibleTo } from "@/lib/navigation";
import { creatorLink } from "@/lib/site-address";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { readMinistryProfile } from "@/server/ministry-profile";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";

type Profile = Awaited<ReturnType<typeof readMinistryProfile>> | null;
type Role = Parameters<typeof visibleTo>[1];
type Audience = Parameters<typeof visibleTo>[2];

/** The ministry page counts once it is published with a name. */
export function storePageDone(profile: Profile) {
  const name = typeof profile?.fields?.name === "string" ? profile.fields.name.trim() : "";
  return Boolean(profile && "published" in profile && profile.published && name);
}

export async function StartSteps({ tenantId, role, audience, published, profile, productHref }: { tenantId: string; role: Role; audience: Audience; published: number; /** Already read by the caller. */ profile?: Profile; /** Where the first product step goes (the empty list sends it to New product). */ productHref?: string }) {
  const t = await getTranslations("StoreDashboard"), root = `/workspaces/${tenantId}`;
  const page = profile !== undefined ? profile : await readMinistryProfile(getDb(), (await pageSession()).user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const pageDone = storePageDone(page);
  const features = linkInBioEnabled() ? ["catalog" as const, "linkInBio" as const] : ["catalog" as const];
  const shows = (id: string) => navEntries.some((entry) => entry.id === id && visibleTo(entry, role, audience, features));
  // "Your page" where it is on, else the Ministry page.
  const pageHref = shows("linkInBio") ? `${root}/link-in-bio` : shows("churchProfile") ? `${root}/church-profile` : undefined;
  const steps: StoreStep[] = [
    { id: "page", title: t("steps.page"), description: pageDone ? creatorLink(tenantId).replace(/^https?:\/\//, "") : t("steps.pageTodo"), state: pageDone ? "done" : "next", href: pageHref },
    { id: "payments", title: t("steps.payments"), description: t("steps.paymentsLine"), state: "waiting" },
    { id: "product", title: t("steps.product"), description: published > 0 ? t("steps.productDone", { count: published }) : t("steps.productTodo"), state: published > 0 ? "done" : "next", href: productHref ?? `${root}/products` },
  ];
  return <StoreChecklist label={t("stepsLabel")} steps={steps} />;
}
