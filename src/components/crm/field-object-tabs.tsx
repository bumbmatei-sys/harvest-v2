"use client";
import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChipRow } from "@/components/discover/discover-chips";

/** People and Organizations field lists: the same chips as People's All and Starred on a phone (founder, 18 Dec 2026), the tabs from 1024px. */
export function FieldObjectTabs({ initial, label, people, companies, personLabel, companyLabel }: { initial: "person" | "company"; label: string; people: React.ReactNode; companies: React.ReactNode; personLabel: string; companyLabel: string }) {
  const [value, setValue] = useState(initial);
  return <Tabs value={value} onValueChange={(next) => setValue(next as "person" | "company")} className="gap-3">
    <div className="lg:hidden"><ChipRow label={label} labelHidden className="mx-0 px-0" chips={[{ id: "person", label: personLabel, active: value === "person", onSelect: () => setValue("person") }, { id: "company", label: companyLabel, active: value === "company", onSelect: () => setValue("company") }]} /></div>
    <TabsList className="max-lg:hidden"><TabsTrigger value="person">{personLabel}</TabsTrigger><TabsTrigger value="company">{companyLabel}</TabsTrigger></TabsList>
    <TabsContent value="person">{people}</TabsContent>
    <TabsContent value="company">{companies}</TabsContent>
  </Tabs>;
}
