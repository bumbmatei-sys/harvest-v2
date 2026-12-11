import { docsQuery, docsRoute } from "@/server/docs-route";
import { importFromDrive, searchDriveFiles } from "@/server/docs-drive-import";
import { officeRouteDeps } from "@/server/office-gate";

// Import from drive: GET searches the person's own drives (documents and spreadsheets), POST imports one file as a new doc. Outside the non-production
// Office gate there are no provider deps, so both answer the neutral 404.
export const GET = docsRoute<{ tenantId: string }>(({ db, user, params, request }) => searchDriveFiles(db, user, params.tenantId, docsQuery(request), officeRouteDeps()), false);
export const POST = docsRoute<{ tenantId: string }>(({ db, user, params, body }) => importFromDrive(db, user, params.tenantId, body, officeRouteDeps()), true);
