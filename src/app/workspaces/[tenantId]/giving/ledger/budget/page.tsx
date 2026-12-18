import { getTranslations } from "next-intl/server";
import { MoneyPage, type MoneyQuery } from "../money-page";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Money"))("pageTitle") }; }

// Project budget: the second view of the same project ledger (Finance is the parent page).
export default function ProjectBudgetPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<MoneyQuery> }) {
  return <MoneyPage params={params} searchParams={searchParams} tab="budget" />;
}
