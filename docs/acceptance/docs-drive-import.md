# Docs: import from a drive (one-time editable copy)

Roadmap line: "Upload or import a Google Doc or spreadsheet from Drive or OneDrive as a one-time editable copy."

## What it does

- **Who.** A person with Docs write access (`docs:write`) and their own Office files connection (`office:files`, owners and admins today) in this ministry. The connection must be the person's own, healthy and on the current provider. Anyone else, another ministry, a malformed id, the Docs gate or the Office gate closed: the same neutral 404.
- **Docs list.** Import from drive sits beside New folder and New (desktop), in the phone More menu and in the phone + menu. It shows only when `driveImportAvailable` finds a usable connection. The empty Docs list (`empty-state15`) shows Create and Import; Import opens the drive picker when available, otherwise the existing file chooser.
- **Picker** (`dashboard-modal3`). `GET /api/workspaces/{tenantId}/docs/drive-import?q=` searches the person's drives on the server and returns documents and spreadsheets only (`importableKind`: Google Docs and Sheets, Word, Excel, OpenDocument, RTF, HTML, CSV); without a search, each drive's top level. Rows: name, source mark, modified date. One file, then Import.
- **Import.** `POST /api/workspaces/{tenantId}/docs/drive-import` with `{ connectionId, fileRef, requestKey, folderId? }`. The server asks the Office provider layer for a one-time export (`OfficeProvider.exportFile`: documents as HTML, spreadsheets as CSV), converts it (`exportToDoc` in `src/lib/docs-drive-import.ts`: the existing HTML importer and the existing `sanitizeDocContent`; a spreadsheet becomes one table, first row as headers, first 200 rows and 20 columns), and creates a new private doc owned by the importer in the open folder.
- **Size limit.** 5 MB of export text, checked before any conversion; stripping head, styles, scripts and comments is a single linear pass (an unclosed block drops the rest of the input) (`driveImportLimits.exportBytes`), and the existing 1,000,000-character import limit after head, styles, scripts, comments and class/id attributes are dropped. Over either: 400 "This file is too large to import (up to 5 MB)." shown in the dialog.
- **What is kept.** The new doc and one audit row `docs.import` with `{ docId, mode: "drive", source: "googleDrive" | "oneDrive", requestKey }`; the row's time is the import time. No provider file id, name, link or export text is stored, and nothing syncs back. The search writes the existing outcome-only `office.files` audit rows.
- **Idempotency.** Per `requestKey` (a UUID the dialog makes per chosen file): an advisory transaction lock on (ministry, person, key), then the audit row is looked up; a repeat returns the first doc and does not export again. The key is not bound to the file (no file id is kept): a client reusing a key for another file gets the first doc.
- **States in the dialog.** Spinner while importing; success closes the dialog with a toast and an Open action; failures stay in the dialog: `reconnect_needed`, `temporarily_unavailable`, `unavailable`, `disabled`, the size error and the unreadable-file error.
- **No migration.** Existing `docs`, `doc_pages` and `audit_logs` columns only.

## The switch

Real provider exports are **off**: `OFFICE_FILE_EXPORT_ENABLED = false` in `src/server/office-provider/connections.ts`, and `ZernioOfficeAdapter.exportFile` throws `DISABLED`. The capability table records `exportFile: "unverified"` for both drives. `fileExportsOn(deps)` is true only for that literal flag or for the synthetic provider supplied by the non-production Office route gate (`officeRouteDeps`, `fileExports: true`), the same shape as calendar writes. With the switch off and a real provider, import answers `{ state: "disabled" }`. Turning it on needs the provider to confirm an export endpoint (format, size cap, rate limits) and a contract test for the adapter, then a separate approval.

**TODO before enabling:** the real `exportFile` call must go through the adapter's `call` with its request timeout (8 s, `AbortSignal.timeout`) and must stop reading the response body once it passes `driveImportLimits.exportBytes`, so a slow or oversized export cannot hold the request or the database transaction open.

The synthetic provider's demo drive holds "Service plan" (document) and "Volunteer rota" (spreadsheet) with synthetic exports, next to the existing "Meeting agenda.txt".

## Tests

- Unit: `tests/unit/docs-drive-import.test.ts` (type filter, HTML slimming and sanitising, CSV to table, size limit, unreadable CSV, fake provider export).
- Integration: `tests/integration/docs-drive-import.test.ts` (permission matrix, other ministry, another person's connection, idempotency, nothing kept from the provider beyond the new doc, the switch).
- E2E: `tests/e2e/docs-drive-import.spec.ts` at 1280 and 390, light and dark, axe, no sideways scroll.
