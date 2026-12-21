"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChipRow } from "@/components/discover/discover-chips";
import type { MyResource } from "@/lib/my-resources";
import { DownloadsList } from "./downloads-list";
import { ResourcesList } from "./resources-list";

/**
 * Library as the navigation reference's one list: chips All (every file of the person's courses and downloads) and Downloads (the copies kept on this device), then the
 * search, the type filters and the rows of the open one. `initial` opens a chip (the old Downloads address). Each part keeps its own behaviour (offline marks, Remove).
 */
export function LibraryList({ resources, user, initial = "all" }: { resources: MyResource[]; user: string; initial?: "all" | "downloads" }) {
  const t = useTranslations("Library");
  const [view, setView] = useState<"all" | "downloads">(initial);
  return <div className="space-y-4" data-library="">
    <ChipRow label={t("views")} labelHidden chips={[
      { id: "all", label: t("viewAll"), active: view === "all", onSelect: () => setView("all") },
      { id: "downloads", label: t("viewDownloads"), active: view === "downloads", onSelect: () => setView("downloads") },
    ]} />
    {view === "all" ? <ResourcesList resources={resources} user={user} /> : <DownloadsList available={resources.map((resource) => resource.key)} user={user} />}
  </div>;
}
