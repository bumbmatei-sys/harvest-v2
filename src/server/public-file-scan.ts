import { fileScanOn } from "./files/scan-gate";
/**
 * Public files are held until a virus check passes them, so the page block that shows them needs BOTH its own switch and the virus check (0400,
 * founder's orchestrator, 25 Dec 2026). Both are off by default, and the only check so far is a pretend one, refused on staging and production.
 */
export const publicFileScanConfigured = (env: Record<string, string | undefined> = process.env) => env.HARVEST_PUBLIC_FILE_SCAN === "enabled" && fileScanOn(env);
