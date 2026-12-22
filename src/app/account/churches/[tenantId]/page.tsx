import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccountPhoneHeader } from "@/components/account/account-phone-header";
import { ChurchPage } from "@/components/churches/church-page";
import { PublicFrame } from "@/components/connect/public-frame";
import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { churchPage, homeChurch } from "@/server/home-church";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function Church({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!churchDirectoryListingEnabled()) notFound();
  const session = await pageSession("personal"), { tenantId } = await params;
  const data = await churchPage(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError && error.status === 404) notFound(); throw error; });
  const current = await homeChurch(getDb(), session.user.id);
  const t = await getTranslations("ChurchPage"), screens = await getTranslations("AccountScreens");
  return <PublicFrame personal notice={false} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:pb-16 lg:py-8">
    <div className="mx-auto max-w-xl space-y-4 lg:mx-0" data-account-screen="church">
      <AccountPhoneHeader title={t("title")} backHref="/account/churches" backLabel={screens("back")} />
      <h1 className="text-2xl font-semibold max-lg:sr-only">{t("title")}</h1>
      <ChurchPage data={data} currentHome={current} />
    </div>
  </PublicFrame>;
}
