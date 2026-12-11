/** Derived from Shadcn UI Kit item drawer1 (free), registry retrieved 2026-12-04, approved 4 Dec 2026 (phone Docs and blog editor). Local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { PhoneDrawer } from "@/components/phone-drawer";

/** The phone Pages drawer: the doc's name, a search over its pages, the page tree (expand, collapse, each row's menu) and New page; it grows to full height. */
export function PagesDrawer({ open, onOpenChange, docName, canAdd, onAdd, tree }: {
  open: boolean; onOpenChange: (open: boolean) => void; docName: string; canAdd: boolean; onAdd: () => void; tree: (query: string) => React.ReactNode;
}) {
  const t = useTranslations("Docs"), [query, setQuery] = useState("");
  return <PhoneDrawer open={open} onOpenChange={(o) => { if (!o) setQuery(""); onOpenChange(o); }} title={docName} expandable data-docs-pages-drawer=""
    footer={canAdd ? <Button type="button" variant="outline" className="min-h-11 w-full gap-2 rounded-full" onClick={onAdd}><Plus aria-hidden="true" />{t("newPage")}</Button> : undefined}>
    <div className="flex flex-col gap-2 px-3 pb-3">
      <InputGroup className="min-h-11">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" aria-label={t("searchPages")} placeholder={t("searchPages")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </InputGroup>
      {tree(query)}
    </div>
  </PhoneDrawer>;
}
