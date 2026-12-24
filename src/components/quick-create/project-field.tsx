"use client";
import { useTranslations } from "next-intl";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { QuickField } from "./quick-form";

export type Preset = { id: string; name: string };
/** A project's own unfinished draft stays apart from the others. */
export const quickKey = (tenantId: string, kind: "event" | "fundraiser", preset?: Preset) => `${tenantId}:${kind}${preset ? `:${preset.id}` : ""}`;

/** Choose the project. The one the form was opened from is always offered, also when the list is slow, fails or does not reach it. */
export function ProjectField({ id, projects, preset }: { id: string; projects: readonly Preset[]; preset?: Preset }) {
  const t = useTranslations("QuickCreate");
  const options = preset && !projects.some((project) => project.id === preset.id) ? [preset, ...projects] : projects;
  if (!options.length) return null;
  return <QuickField id={id} label={t("project")}><NativeSelect id={id} name="project" defaultValue={preset?.id ?? ""} key={options.length} className="w-full">
    <NativeSelectOption value="">{t("noProject")}</NativeSelectOption>{options.map((project) => <NativeSelectOption key={project.id} value={project.id}>{project.name}</NativeSelectOption>)}
  </NativeSelect></QuickField>;
}
