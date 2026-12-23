"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Compass, GraduationCap } from "lucide-react";
import { ToolScreen } from "@/components/personal/tool-screen";
import { ChipRow } from "@/components/discover/discover-chips";
import { PageChips } from "@/components/shell/page-chips";
import type { MyResource } from "@/lib/my-resources";
import { DownloadsList } from "./downloads-list";
import { ResourcesList } from "./resources-list";

/**
 * Library as the navigation reference's one list: chips All (every file of the person's courses and downloads) and Downloads (the copies kept on this device), then the
 * search, the type filters and the rows of the open one. `initial` opens a chip (the old Downloads address). Each part keeps its own behaviour (offline marks, Remove).
 */
export function LibraryList({ resources, user, initial = "all" }: { resources: MyResource[]; user: string; initial?: "all" | "downloads" }) {
  const t = useTranslations("Library"), nav = useTranslations("ComponentsAppShell");
  const [view, setView] = useState<"all" | "downloads">(initial), [query, setQuery] = useState("");
  const label = view === "all" ? t("search") : t("searchDownloads");
  return <div data-library="">
    <ToolScreen search={{ value: query, onChange: setQuery, label, placeholder: view === "all" ? t("searchPlaceholder") : label }} moreTitle={nav("phoneLibrary")} more={[{ id: "courses", label: nav("courses"), icon: GraduationCap, href: "/account/learning" }, { id: "discover", label: t("explore"), icon: Compass, href: "/discover" }]}>
    <ChipRow label={t("views")} labelHidden className="mx-0 px-0" chips={[
      { id: "all", label: t("viewAll"), active: view === "all", onSelect: () => { setView("all"); setQuery(""); } },
      { id: "downloads", label: t("viewDownloads"), active: view === "downloads", onSelect: () => { setView("downloads"); setQuery(""); } },
    ]} />
    {view === "all" ? <ResourcesList resources={resources} user={user} query={query} onQuery={setQuery} /> : <DownloadsList available={resources.map((resource) => resource.key)} user={user} query={query} onQuery={setQuery} />}
    </ToolScreen>
  </div>;
}
