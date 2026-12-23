import { getTranslations } from "next-intl/server";
import { ChipRow } from "@/components/discover/discover-chips";

/** Churches and ministers are two directories of the personal app: two chips, shown while both are open. */
export async function DirectorySwitch({ current }: { current: "churches" | "ministers" }) {
  const t = await getTranslations("Directories");
  return <ChipRow label={t("label")} labelHidden className="mx-0 px-0" chips={(["churches", "ministers"] as const).map((id) => ({ id, label: t(id), active: id === current, href: `/account/${id}` }))} />;
}
