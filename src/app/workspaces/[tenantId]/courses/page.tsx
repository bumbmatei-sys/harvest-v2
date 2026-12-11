import { getTranslations } from "next-intl/server";
import { CatalogListPage } from "@/components/catalog/catalog-list-page";

export async function generateMetadata() { return { title: (await getTranslations("Catalog"))("coursesTitle") }; }
export default function CoursesPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string | string[] }> }) { return <CatalogListPage params={params} searchParams={searchParams} kind="course" />; }
