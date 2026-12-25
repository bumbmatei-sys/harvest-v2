import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { SignInAgain } from "@/components/platform/sign-in-again";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item";
import { getDb } from "@/db/client";
import { stepIds } from "@/lib/first-steps";
import { optionalSession } from "@/server/page-session";
import { firstWeekTotals, totalsReportEnabled, type Cell } from "@/server/platform/first-week";
import { assertFreshSignIn, staffRole } from "@/server/platform/staff";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> { const t = await getTranslations("PlatformTotals"); return { title: t("title"), robots: { index: false, follow: false } }; }

// Harvest staff only, with a sign-in from the last 15 minutes. Off (the neutral 404) until HARVEST_TOTALS_REPORT is turned on after the privacy review.
export default async function TotalsPage() {
  if (!totalsReportEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  if (!session || !(await staffRole(getDb(), session.user.id).catch(() => null))) notFound();
  const t = await getTranslations("PlatformTotals"), home = await getTranslations("PlatformHome");
  const frame = (children: React.ReactNode) => <StaffPageFrame title={t("title")} skip={home("skip")} role={home("role")} openBadge={null}>{children}</StaffPageFrame>;
  let fresh = true;
  try { assertFreshSignIn(session.session.createdAt, new Date()); } catch { fresh = false; }
  if (!fresh) return frame(<SignInAgain label={t("signInAgain")} next="/platform/totals" />);
  const totals = await firstWeekTotals(getDb(), session.user.id);
  const steps = await getTranslations("FirstSteps.steps"), format = await getFormatter();
  const shown = (cell: Cell | undefined) => typeof cell === "number" ? format.number(cell) : cell === "hidden" ? t("hidden") : t("few");
  const row = (key: string, label: string, cell: Cell | undefined) => <Item key={key} role="listitem" variant="outline" data-total={key}>
    <ItemContent><ItemTitle>{label}</ItemTitle></ItemContent>
    <ItemActions><span className="text-sm font-medium tabular-nums">{shown(cell)}</span></ItemActions>
  </Item>;
  const month = (value: string) => format.dateTime(new Date(`${value}-01T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  return frame(<div className="max-w-xl space-y-6">
    <section aria-labelledby="totals-unfinished" className="space-y-2">
      <h2 id="totals-unfinished" className="text-base font-semibold">{t("unfinished")}</h2>
      <ItemGroup className="gap-2">{(["type", "goal", "name", "plan"] as const).map((step) => row(`unfinished-${step}`, t(`stopped.${step}`), totals.unfinished[step]))}</ItemGroup>
    </section>
    <Accordion type="multiple" defaultValue={totals.months.slice(0, 1).map((item) => item.month)}>
      {totals.months.map((item) => <AccordionItem key={item.month} value={item.month} data-totals-month={item.month}>
        <AccordionTrigger>{month(item.month)}</AccordionTrigger>
        <AccordionContent className="space-y-4">
          <ItemGroup className="gap-2">
            {row("created", t("created"), item.ministries.created)}
            {row("firstDone", t("firstDone"), item.ministries.firstDone)}
            {row("nextDone", t("nextDone"), item.ministries.nextDone)}
            {row("hid", t("hid"), item.ministries.hid)}
          </ItemGroup>
          <h3 className="text-sm font-semibold">{t("steps")}</h3>
          <ItemGroup className="gap-2">{stepIds.map((id) => row(`step-${id}`, steps(`${id}.title`), item.ministries.steps[id]))}</ItemGroup>
          <h3 className="text-sm font-semibold">{t("people")}</h3>
          <ItemGroup className="gap-2">
            {row("accounts", t("accounts"), item.people.accounts)}
            {row("finished", t("finished"), item.people.finished)}
            {row("skipped", t("skipped"), item.people.skipped)}
          </ItemGroup>
        </AccordionContent>
      </AccordionItem>)}
    </Accordion>
  </div>);
}
