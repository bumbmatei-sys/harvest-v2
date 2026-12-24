/** Harvest-owned: the desktop list search, the shadcn InputGroup as the CRM deal toolbar draws it. Notes in docs/ui-sources/desktop-lists.md. */
"use client";
import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";

export function ListSearch({ value, onChange, label, placeholder, className }: { value: string; onChange: (value: string) => void; label: string; placeholder: string; className?: string }) {
  return <InputGroup className={cn(className)}>
    <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
    <InputGroupInput type="search" aria-label={label} placeholder={placeholder} maxLength={100} value={value} onChange={(event) => onChange(event.target.value)} />
  </InputGroup>;
}
