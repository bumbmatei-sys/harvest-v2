"use client";
import type { QuickCreate } from "@/lib/quick-create";
import { QuickGift } from "./quick-gift";
import { QuickTask } from "./quick-task";

/** Opens the form a phone Create row asks for, over the current page. Each kind is a form over an existing service; a kind without a form draws nothing. */
export function QuickCreateHost({ create, onClose }: { create: QuickCreate | null; onClose: () => void }) {
  if (!create) return null;
  const { kind, tenantId } = create;
  if (kind === "gift") return <QuickGift key={kind} tenantId={tenantId} onClose={onClose} />;
  if (kind === "followUp" || kind === "reminder") return <QuickTask key={kind} kind={kind} tenantId={tenantId} onClose={onClose} />;
  return null;
}
