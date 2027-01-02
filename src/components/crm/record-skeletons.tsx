import { useTranslations } from "next-intl";
import { BoardSkeleton, ListSkeleton, RecordSkeleton } from "@/components/list-skeleton";

export { BoardSkeleton, ListSkeleton, RecordSkeleton };

export function PeopleLoading() { const t = useTranslations("Crm"); return <ListSkeleton label={t("loadingPeople")} />; }
export function CompaniesLoading() { const t = useTranslations("Crm"); return <ListSkeleton label={t("loadingCompanies")} />; }
export function RecordLoading() { const t = useTranslations("Crm"); return <RecordSkeleton label={t("loadingRecord")} />; }
export function PipelinesLoading() { const t = useTranslations("Deals"); return <BoardSkeleton label={t("loadingPipelines")} />; }
export function DealLoading() { const t = useTranslations("Deals"); return <RecordSkeleton label={t("loadingDeal")} />; }
export function TasksLoading() { const t = useTranslations("Tasks"); return <ListSkeleton label={t("loadingTasks")} tiles />; }
export function ImportsLoading() { const t = useTranslations("Imports"); return <ListSkeleton label={t("loadingImports")} />; }
export function ImportLoading() { const t = useTranslations("Imports"); return <RecordSkeleton label={t("loadingImport")} />; }
