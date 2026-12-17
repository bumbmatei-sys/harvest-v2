/** Derived from Shadcn UI Kit item tables19 (premium), registry retrieved 2026-12-17, approved 2026-11-16 (People screen layout). Local changes: docs/ui-sources.md. */
import { useFormatter, useTranslations } from "next-intl";
import { CRM_PAGE_SIZE } from "@/lib/crm-input";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from "@/components/ui/pagination";

/** Page links keep every active search, filter and sort parameter. */
export function RecordPagination({ base, params, page, total, label, pageSize = CRM_PAGE_SIZE, card = false }: { base: string; params: Record<string, string> | string; page: number; total: number; label: string; pageSize?: number; /** The list card footer (kit tables19): the range line and ghost icon buttons, as server links. */ card?: boolean }) {
  const t = useTranslations("Crm");
  const tPagination = useTranslations("ComponentsUiPagination");
  const format = useFormatter();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1 && page <= 1) return null;
  const href = (next: number) => { const query = new URLSearchParams(params); if (next > 1) query.set("page", String(next)); else query.delete("page"); const value = query.toString(); return value ? `${base}?${value}` : base; };
  const numbers = [...new Set([1, page - 1, page, page + 1, pages])].filter((value) => value >= 1 && value <= pages).sort((a, b) => a - b);
  const first = (page - 1) * pageSize + 1, last = Math.min(page * pageSize, total);
  if (card) return <>
    <p className="text-sm text-muted-foreground tabular-nums">{total ? t("showingRange", { first: format.number(first, "integer"), last: format.number(last, "integer"), total: format.number(total, "integer") }) : t("noRecordsOnThisPage")}</p>
    <nav aria-label={label} className="flex items-center gap-1">
      <Button variant="ghost" size="icon-responsive" asChild={page > 1} disabled={page <= 1} className="lg:size-8" aria-label={tPagination("goToPreviousPage")}>{page > 1 ? <Link href={href(page - 1)}><ChevronLeft /></Link> : <ChevronLeft />}</Button>
      {numbers.map((number, index) => <span key={number} className="flex items-center">{index > 0 && number - numbers[index - 1] > 1 && <PaginationEllipsis />}
        <Button variant={page === number ? "outline" : "ghost"} size="icon-responsive" asChild className="lg:size-8" aria-current={page === number ? "page" : undefined} aria-label={t("pageValue", { number: format.number(number, "integer") })}><Link href={href(number)}>{format.number(number, "integer")}</Link></Button></span>)}
      <Button variant="ghost" size="icon-responsive" asChild={page < pages} disabled={page >= pages} className="lg:size-8" aria-label={tPagination("goToNextPage")}>{page < pages ? <Link href={href(page + 1)}><ChevronRight /></Link> : <ChevronRight />}</Button>
    </nav>
  </>;
  return <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
    <p className="text-xs text-muted-foreground tabular-nums">{total ? t("showingRange", { first: format.number(first, "integer"), last: format.number(last, "integer"), total: format.number(total, "integer") }) : t("noRecordsOnThisPage")}</p>
    <Pagination aria-label={label} className="mx-0 w-auto"><PaginationContent className="max-lg:[&_a]:min-h-11 max-lg:[&_a]:min-w-11">
      <PaginationItem><PaginationPrevious href={page > 1 ? href(page - 1) : href(page)} aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} className={page <= 1 ? "pointer-events-none opacity-50" : ""} /></PaginationItem>
      {numbers.map((number, index) => <PaginationItem key={number} className="flex items-center">{index > 0 && number - numbers[index - 1] > 1 && <PaginationEllipsis />}<PaginationLink href={href(number)} isActive={page === number} aria-label={t("pageValue", { number: format.number(number, "integer") })}>{format.number(number, "integer")}</PaginationLink></PaginationItem>)}
      <PaginationItem><PaginationNext href={page < pages ? href(page + 1) : href(page)} aria-disabled={page >= pages} tabIndex={page >= pages ? -1 : undefined} className={page >= pages ? "pointer-events-none opacity-50" : ""} /></PaginationItem>
    </PaginationContent></Pagination>
  </div>;
}
