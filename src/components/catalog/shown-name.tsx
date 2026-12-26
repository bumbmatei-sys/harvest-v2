"use client";
import { useId } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { CatalogForm } from "@/lib/catalog";

/** The name people see for a product's file; empty means the file's own, and the file in Files keeps its name. */
export function ShownName({ id, form, set, label, own }: { id: string; form: CatalogForm; set: (key: "fileTitles", value: CatalogForm["fileTitles"]) => void; label: string; own: string }) {
  const field = useId();
  return <Field><FieldLabel htmlFor={field}>{label}</FieldLabel>
    <Input id={field} className="min-h-11" maxLength={120} placeholder={own} value={form.fileTitles[id] ?? ""} onChange={(event) => set("fileTitles", { ...form.fileTitles, [id]: event.target.value })} data-shown-name="" /></Field>;
}
