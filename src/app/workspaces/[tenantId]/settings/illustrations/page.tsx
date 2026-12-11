import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { Card } from "@/components/ui/card";
import { Illustration, illustrationSizes, type IllustrationSize } from "@/components/illustration/illustration";
import { illustrationGroupEntries } from "@/components/illustration/illustrations";

const sizes = Object.keys(illustrationSizes) as IllustrationSize[];

/** Review page for the illustration system (founder exception, 11 Dec 2026): every picture at every size in the current theme. Owners and admins; not in the navigation. */
export default async function IllustrationsPreviewPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const t = await getTranslations("IllustrationsPreview");
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || (workspace.role !== "owner" && workspace.role !== "admin")) return <AccessState />;
  return <div className="space-y-8" data-illustrations-preview>
    <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
    {illustrationGroupEntries.map(([group, names]) =>
      <section key={group} aria-labelledby={`illustrations-${group}`} className="space-y-3">
        <h2 id={`illustrations-${group}`} className="text-base font-semibold">{t(`groups.${group}`)}</h2>
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {names.map((name) => <li key={name}><Card className="h-full gap-3 p-4 shadow-soft" data-preview={name}>
            <div className="flex flex-wrap items-end gap-4">{sizes.map((size) => <Illustration key={size} name={name} size={size} />)}</div>
            {/* Each name is a link to its own card, so a picture can be pointed at in review (and the scrolling page has focusable content). */}
            <a id={name} href={`#${name}`} className="inline-flex min-h-11 w-fit items-center font-mono text-xs text-muted-foreground underline-offset-4 hover:underline">{name}</a>
          </Card></li>)}
        </ul>
      </section>)}
  </div>;
}
