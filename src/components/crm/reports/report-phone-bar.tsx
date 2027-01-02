/** Harvest-owned: no kit code of its own. The period button opens the approved dashboard-dropdown7 pattern on the shared DropdownMenu (radio items); the More menu is button-group15's PhoneRoundButton holding the CSV exports. Layout from the founder's harvest-mobile prototype (people.js Reports, "Last 30 days"). Notes: docs/ui-sources.md. */
"use client";

import { CalendarDays, ChevronDown, Download, Ellipsis } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { reportPeriods, type ReportPeriod } from "@/lib/crm-reports";
import type { ReportTable } from "@/lib/crm-reports-csv";
import { downloadOnClick } from "@/lib/download";

export type ReportExport = { table: ReportTable; label: string };

/**
 * The reports screen's top row on a phone: one period button (the five periods of the desktop tabs in a menu), the scope badge passed in, and a round More
 * menu with every CSV export of the desktop cards (owners and admins only; the route enforces it). Hidden from 1024px, where the tabs and card buttons stay.
 */
export function ReportPhoneBar({ tenantId, period, onPeriod, exports, scope }: { tenantId: string; period: ReportPeriod; onPeriod: (period: ReportPeriod) => void; exports: readonly ReportExport[]; scope: React.ReactNode }) {
  const t = useTranslations("CrmReports");
  return <div className="flex min-w-0 items-center gap-2 lg:hidden" data-report-phone-bar="">
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11 rounded-full px-4" aria-label={t("phone.periodButton", { period: t(`periods.${period}`) })} data-report-period-button="">
          <CalendarDays aria-hidden="true" />{t(`periods.${period}`)}<ChevronDown aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{t("period")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={period} onValueChange={(value) => onPeriod(value as ReportPeriod)}>
          {reportPeriods.map((value) => <DropdownMenuRadioItem key={value} value={value} className="min-h-11" data-testid={`phone-period-${value}`}>{t(`periods.${value}`)}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {scope}
    {exports.length > 0 && <div className="ms-auto">
      <DropdownMenu>
        <DropdownMenuTrigger asChild><PhoneRoundButton label={t("phone.more")} data-report-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs text-muted-foreground">{t("phone.exports")}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {exports.map(({ table, label }) => <DropdownMenuItem key={table} asChild className="min-h-11">
            <a href={`/api/workspaces/${tenantId}/crm/reports/export?table=${table}&period=${period}`} download onClick={downloadOnClick} data-testid={`phone-report-export-${table}`}><Download aria-hidden="true" />{label}</a>
          </DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>}
  </div>;
}
