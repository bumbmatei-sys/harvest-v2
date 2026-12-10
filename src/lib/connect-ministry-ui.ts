import { defineStatusTones } from "./status-tone";

// Shared by the ministry-wide Connect screens (server pages and client lists).
export type LinkChip = "all" | "published" | "disabled" | "draft";
export const linkChips: readonly LinkChip[] = ["all", "published", "disabled", "draft"];
export const linkTone = defineStatusTones({ draft: "neutral", published: "success", disabled: "warning", archived: "pending", expired: "pending" });
export type ResponseChip = "all" | "pending" | "associated";
export const responseChips: readonly ResponseChip[] = ["all", "pending", "associated"];
export const responseTone = defineStatusTones({ pending: "info", associated: "success" });
