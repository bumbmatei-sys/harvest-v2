"use client";
import { FileText } from "lucide-react";
import { PhoneMoreSheet } from "./phone-more-sheet";

/** PhoneMoreSheet for a server page: its extra actions are plain links (label and href), so no icon function crosses from the server. */
export function PhoneLinksSheet({ title, label, links }: { title: string; label?: string; links: readonly { id: string; label: string; href: string }[] }) {
  return <PhoneMoreSheet title={title} label={label} actions={links.map((link) => ({ id: link.id, label: link.label, href: link.href, icon: FileText }))} />;
}
