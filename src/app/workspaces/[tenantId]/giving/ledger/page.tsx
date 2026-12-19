import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { MoneyPage, type MoneyQuery } from "./money-page";

export const dynamic = "force-dynamic";
export async function generateMetadata({ searchParams }: { searchParams: Promise<MoneyQuery> }) {
  const full = (await searchParams).view === "all";
  return { title: full ? (await getTranslations("Ledger"))("title") : (await getTranslations("Money"))("pageTitle") };
}

// Finance: the Finance view of the project ledger (Project budget is /budget). `?tab=budget` links, such as the project Budget tab's, go to the Project budget page.
export default async function FinancePage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<MoneyQuery> }) {
  const query = await searchParams;
  if (query.tab === "budget") {
    const { tenantId } = await params, next = new URLSearchParams();
    for (const key of ["project", "campaign", "record"] as const) { const value = query[key]; if (value) next.set(key, value); }
    redirect(`/workspaces/${tenantId}/giving/ledger/budget${next.size ? `?${next}` : ""}`);
  }
  return <MoneyPage params={params} searchParams={Promise.resolve(query)} tab="finance" />;
}
