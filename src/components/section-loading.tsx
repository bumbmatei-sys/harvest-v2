import { useTranslations } from "next-intl";
import { ListSkeleton } from "@/components/list-skeleton";

/**
 * What a ministry section shows while it loads (Phase 8 speed, 14 Dec): the shared list skeleton the phone section placeholder already shows, so a
 * tap answers at once instead of keeping the old page on screen until the new one has come back from the server. No new kit item. Used as the
 * `loading.tsx` of the sections the founder's staging visits measured as slow.
 */
export function SectionLoading() {
  const t = useTranslations("ComponentsAppShell");
  return <ListSkeleton label={t("loadingSection")} />;
}
