"use client";
import { ChipRow } from "@/components/discover/discover-chips";

/** Page sections as a chip row (the sections swap the page body and the URL, so they are navigation, not tab panels). */
export function TabNav({ label, value, onChange, items }: { label: string; value: string; onChange: (value: string) => void; items: { value: string; label: string; count?: number }[] }) {
  return <ChipRow label={label} labelHidden className="mx-0 max-w-full self-start px-0" chips={items.map((item) => ({ id: item.value, label: item.label, count: item.count, active: value === item.value, onSelect: () => onChange(item.value) }))} />;
}
