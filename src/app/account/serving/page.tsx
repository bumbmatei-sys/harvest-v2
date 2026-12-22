import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { pageSession } from "@/server/page-session";
import { AccountScreen } from "@/components/account/account-screen";
import { MyServing } from "@/components/serving/my-serving";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The person's own serving and the invitations waiting for them; where an invitation mail opens. Opening it changes nothing. */
export default async function Serving() {
  // Closed in production with the other personal tools until they are switched on.
  if (!freeCatalogEnabled()) notFound();
  await pageSession("personal");
  const t = await getTranslations("MyServing");
  return <AccountScreen slot="serving" title={t("title")} backHref="/account/welcome">
    <MyServing />
  </AccountScreen>;
}
