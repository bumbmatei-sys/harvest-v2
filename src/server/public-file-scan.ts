/**
 * Public files are held until a malware check passes them, and no check is wired in yet, so the page block that shows them is offered only once one
 * is (founder's orchestrator, 25 Dec 2026). Off by default; this never loosens the check itself.
 */
export const publicFileScanConfigured = (env: Record<string, string | undefined> = process.env) => env.HARVEST_PUBLIC_FILE_SCAN === "enabled";
