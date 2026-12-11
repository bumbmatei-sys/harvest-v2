/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/products/create/add-product-form.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import { useTranslations } from "next-intl";
import { Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { publicPath, type CatalogKind } from "@/lib/catalog";

/**
 * The editor's Details step in the kit's add-product layout (its two columns from a 768px step width, a container query, so they stack beside the preview): the details card (title, address, summary) and the images card (the cover field) in the wide column,
 * the status card (state and who can open it, with Change to the Access step) in the narrow one. Categories, SKU, barcode, variants and pricing are not used:
 * Harvest has no categories, and the price is set on the Sales page step.
 */
export function CatalogDetailsStep({ kind, title, slug, summary, editable, addressLocked, invalid, onTitle, onAddress, onSummary, cover, status, access, onAccess }: {
  kind: CatalogKind; title: string; slug: string; summary: string; editable: boolean; /** Published addresses are fixed. */ addressLocked: boolean;
  invalid: { title: boolean; address: boolean }; onTitle: (value: string) => void; onAddress: (value: string) => void; onSummary: (value: string) => void;
  /** The cover field, or nothing for a reader. */ cover: React.ReactNode; /** The state badge. */ status: React.ReactNode; /** Who can open it, in words. */ access: string;
  onAccess: () => void;
}) {
  const t = useTranslations("Catalog.editor");

  return (
        <div className="@container" data-slot="catalog-details"><div className="grid gap-4 @3xl:grid-cols-6">
          <div className="min-w-0 space-y-4 @3xl:col-span-4">
            <Card>
              <CardHeader>
                <CardTitle><h3 className="text-base font-semibold">{t("detailsCardTitle", { kind })}</h3></CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <Field>
                    <FieldLabel htmlFor="catalog-title">{t("fields.title")}</FieldLabel>
                    <Input id="catalog-title" className="min-h-11" value={title} maxLength={120} required disabled={!editable} aria-invalid={invalid.title || undefined}
                      onChange={(event) => onTitle(event.target.value)} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="catalog-address">{t("fields.address")}</FieldLabel>
                    <InputGroup className="min-h-11"><InputGroupAddon><InputGroupText>{publicPath(kind, "")}</InputGroupText></InputGroupAddon>
                      <InputGroupInput id="catalog-address" className="min-h-11" dir="ltr" value={slug} maxLength={60} required readOnly={!editable || addressLocked} aria-invalid={invalid.address || undefined}
                        onChange={(event) => onAddress(event.target.value.toLowerCase())} /></InputGroup>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="catalog-summary">{t("fields.summaryOptional")}</FieldLabel>
                    <Textarea id="catalog-summary" rows={4} value={summary} maxLength={2000} disabled={!editable} onChange={(event) => onSummary(event.target.value)} />
                  </Field>
                </div>
              </CardContent>
            </Card>
            {/* -- Images -- */}
            {cover && <Card>
              <CardHeader>
                <CardTitle><h3 className="text-base font-semibold">{t("imagesTitle")}</h3></CardTitle>
              </CardHeader>
              <CardContent>
                {cover}
              </CardContent>
            </Card>}
          </div>
          <div className="min-w-0 space-y-4 @3xl:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle><h3 className="text-base font-semibold">{t("statusTitle")}</h3></CardTitle>
                <CardAction>{status}</CardAction>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <p className="flex min-w-0 items-start gap-2 text-sm break-words" data-details-access=""><Users className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{access}</p>
                  <Button type="button" variant="outline" className="min-h-11 w-full lg:min-h-9" onClick={onAccess}>{t(editable ? "access.change" : "access.view")}</Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div></div>
  );
}
