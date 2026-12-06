/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/academy/components/courses-list.tsx. Harvest changes: docs/ui-sources.md. */
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowRight, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { publicCoverSrc } from "@/lib/catalog";
import type { MyPurchase } from "@/server/free-catalog";

/**
 * The caller's own products (downloads) from any ministry, the sibling of CoursesListTable: from 768px the kit table (product with its cover, when it was
 * added, Open); on phones one card per product, each a 44px link. `hrefOf` is where a product opens (its page under the ministry's Discover).
 */
export function PurchasesListTable({ items, hrefOf }: { items: MyPurchase[]; hrefOf: (slug: string) => string }) {
  const t = useTranslations("MyLearning"), format = useFormatter();
  const cover = (item: MyPurchase) => item.hasCover ? publicCoverSrc(item.slug) : null;
  const added = (item: MyPurchase) => format.dateTime(new Date(item.enrolledAt), { dateStyle: "medium" });
  return (
    <Card className="pb-0" data-slot="my-purchases">
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">{t("productsTitle")}</h2></CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col p-0 [&_[data-slot=table-container]]:flex-1">
        <ul className="divide-y border-t md:hidden" aria-label={t("productsTitle")}>
          {items.map((item) => (
            <li key={item.slug}>
              <Link href={hrefOf(item.slug)} prefetch={false} className="hover:bg-muted flex min-h-11 items-center gap-3 px-(--card-pad) py-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-my-purchase={item.slug}>
                <CatalogCover src={cover(item)} kind="download" className="aspect-video w-16 shrink-0 rounded-md border" />
                <span className="flex min-w-0 grow flex-col">
                  <strong className="font-medium break-words">{item.title}</strong>
                  <span className="text-muted-foreground text-xs">{t("addedOn", { date: added(item) })}</span>
                </span>
                <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        <Table className="hidden table-fixed md:table [&_td:first-child]:ps-(--card-pad) [&_td:last-child]:pe-(--card-pad) [&_th:first-child]:ps-(--card-pad) [&_th:last-child]:pe-(--card-pad)">
          <TableHeader>
            <TableRow>
              <TableHead>{t("columns.product")}</TableHead>
              <TableHead className="w-40">{t("columns.added")}</TableHead>
              <TableHead className="w-36"><span className="sr-only">{t("columns.action")}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.slug}>
                <TableCell>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="bg-muted flex w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border">
                      <CatalogCover src={cover(item)} kind="download" className="aspect-video w-full" />
                    </div>
                    <div className="truncate font-medium">{item.title}</div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground tabular-nums">{added(item)}</TableCell>
                <TableCell>
                  <div className="text-end whitespace-nowrap">
                    <Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" asChild>
                      <Link href={hrefOf(item.slug)} prefetch={false}>
                        {t("open")}<span className="sr-only"> {item.title}</span> <ChevronRight aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="text-muted-foreground border-t px-(--card-pad) py-3 text-sm">{t("products", { count: items.length })}</div>
      </CardContent>
    </Card>
  );
}
