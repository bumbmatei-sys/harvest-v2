# Implementation plan — Data ownership and portability

Companion to [PRD](../prd/data-ownership-portability.md). Design only; verify current main, AGENTS.md, CLAUDE.md, approved UI kit and activation policies before implementing. No production recovery, import, deletion, external connector, provisioning or deploy authorized.

## 1. Inventory, reuse and sequence

| Existing source verified | Reuse / investigation |
|---|---|
| [crm-imports.ts](../../src/server/crm-imports.ts) | createImport, parseImportCsv, listImports, getImport, updateImport, previewImport, commitImport, rollbackImport; preserve mapping/version, tenant-unique identifiers, canonical crypto/identifiers, audit and import row status. Audit actual rollback guarantees and cap integration. |
| [crm-export.ts](../../src/server/crm-export.ts) | exportRecords/exportCount, CSV output, permission-filtered columns, source restrictions, 50k rows. Reuse rather than bypass. Audit streaming and field coverage. |
| [account-deletion.ts](../../src/server/account-deletion.ts) | recent sign-in (15 minutes), soleOwnerMinistries, accountDeletionBlockers, existing ownership-transfer endpoint reference, provider disconnect fail-closed. Audit actual export/delete UI, jobs, transfer implementation and error paths. |
| [workspaces.ts](../../src/server/workspaces.ts) | withTenant/withUser, owner invariant, serialized membership changes. Never introduce parallel owner model. |
| [feature access acceptance](../acceptance/feature-access-server.md) | existing permissions, sensitive export restrictions, last-owner safeguard, role and case revocation. |
| [HC retention](../acceptance/hc-retention.md) | existing bounded worker sweep, tombstone/expiry/health checks and restricted worker role. Generic trash cannot override these. |
| [Cloudflare migration](../prd/cloudflare-infrastructure-migration.md) | existing Neon/R2 architecture, isolated worker roles, approved provider gates, backup/cutover readiness. |

A guessed account-export.ts path was not found; locate actual implementation via repo inventory before planning new export services. Do not assume missing by path alone. Map each DATA-01–10 requirement to actual route, service, schema, permission, feature gate, tests, gap and owner. Audit all domain import/export/delete policies, object storage, file versions, legal holds, archive, actual current backup retention and recovery capability. Reconcile #586–592, plan quotas and public visibility. The following order is proposed, not new launch scope.

| Slice | Build / extend | Exit evidence |
|---|---|---|
| D0 inventory and ADR | Ownership/rights matrix, current backup and restore assessment, source adapter audit, approved policies | Evidence/gap list, actual cost and recovery objectives proposed, no activation |
| D1 core Data Center | Reuse CRM CSV import mapping/preview/rollback and permitted CSV export; add Settings entry and privacy links; quota and stale preview checks | Two-tenant synthetic import/export end-to-end, accurate counts, consent/permission/rollback tests |
| D2 recovery foundation | Backup manifest/checksums, recovery runbook and isolated restore drill, current erasure replay design | Measured DB/object recovery, verified no side effects; separate authorized infrastructure changes |
| D3 broad exports | Typed per-domain export adapters, secure jobs/artifact lifecycle, versioned manifest, open formats and media streaming | Archive schema/fidelity/size tests, revoked grant and artifact expiry, no secret or restricted data |
| D4 ownership/privacy | Existing transfer/recent sign-in flow, privacy center/rights links, billing/integration separation | Explicit accept/decline/expire, last-owner race, disconnect failure, no data leakage |
| D5 trash/history | Domain eligibility registry, expiry and restore, version history reuse | Ordinary restore/expiry, no erasure resurrection, finance correction |
| D6 migration adapters | XLSX parser, then verified priority sources by pilot demand; scoped source authorization, assisted migration procedure | Actual adapter coverage, licensed exports and safe imports; separately approved connectivity |
| D7 portable import and tenant transfer | Archive validation, target mapping, consent/redaction and recipient approval, isolated tenant reconstruction | Round-trip supported fields, two-tenant denial, no erased/secret/permission transfer |
| D8 readiness | Pilots, recovery rehearsal, evidence, rollout/rollback | Independent review, exact-head CI, founder separate activation |

P0 D1/D2 and core privacy controls may run in parallel after D0; don't block launch on unapproved P2 features or rebuild shipped services.

## 2. First vertical slice: existing CRM import → export

Use synthetic tenant A, unrelated tenant B and distinct roles. Upload a small CSV with source IDs, duplicates, missing values, one unknown consent and one suppression. Map supported columns via existing import service, preview create/update/skip/problem with resulting quota, fix ambiguous matches, commit with explicit confirmation; verify retry doesn't duplicate, unknown remains not sendable, and CRM/partner views use same contact. Export authorized fields using existing exportCount/exportRecords, compare expected records; unauthorized notes/other tenant and revoked user denied. Rollback safe new imports without overwriting subsequent edits, report conflicts. Test malicious spreadsheet cells and malformed file. Never activate real sending or collection. Extend actual existing service where necessary, not another import table.

## 3. Shared migration adapter and staging contract

Design only, choose actual type names after inventory:
```ts
type Dataset = "contacts" | "projects" | "finances" | "events" | "courses" | "documents" | "files" | "content" | "community" | "configuration";
type SourceRef = { adapter: string; version: number; sourceRecordId: string };
type PreviewOutcome = "create" | "update" | "skip" | "problem";
type ImportDecision = { source: SourceRef; dataset: Dataset; outcome: PreviewOutcome; expectedTargetVersion?: number };
```
Source adapter parses authorized input into versioned neutral staging records; no direct writes from parser. Reuse current crmImports/crmImportRows for contacts; don't create parallel generic storage until justified. Each domain adapter validates mapped input and calls canonical create/update/link functions with current auth and idempotency key. Read-only source integrations scoped and expiring, no untrusted URL fetch or unsupported scrape. Keep provenance/source ID scoped by tenant/source and unique mapping only when safe; distinguish source duplicates from target duplicates. Explicit consent/evidence fields, never infer from source membership or import opt-outs as opted in. Use canonical encrypted identifier services. Logs/errors contain row index/error code, not sensitive values. 

Upload validation: max bytes/rows/files/decompressed size/depth; streaming parse; allowlist formats and file signatures, no macro execution, formulas inert, zip slip/symlinks/bombs rejected, malware scan/quarantine and safe filenames. Protect temp objects, encrypted staging, per-user/tenant expiry/purge, only authorized workers. Do not send imported contents to AI. Suggest deterministic mappings then require review. Preview version tied to mapping, source hash, target versions and quota; commit revalidates permission, consent, cap and source identity, conflict returns preview. Use existing transaction/row locks/idempotency and job lease infrastructure where available; bounded batches, stable row keys, status/retry/cancel and resumability. No side effects except explicit canonical draft/record mutation. Unknown outcome reconcile before retry. Undo manifest records created IDs and before/after versions; revert only allowed changes without later edits, linked usage, legal retention or finance audit conflict; manual resolution otherwise. Rollback not global DB revert.

## 4. Portable export format and artifact delivery

Proposed v1 JSON manifest, not production schema:
```json
{
  "format": "harvest-portable",
  "schemaVersion": 1,
  "exportId": "synthetic-export",
  "snapshotAt": "2026-12-15T00:00:00Z",
  "scope": "authorized-workspace",
  "datasets": [{"kind": "contacts", "path": "contacts/records.json", "count": 0}],
  "files": [{"path": "contacts/records.json", "bytes": 2, "sha256": "<computed hash>", "mediaType": "application/json"}],
  "relationships": [],
  "exclusions": ["provider credentials", "restricted response data"],
  "warnings": []
}
```
All file checksums calculated from exact exported bytes. Export-local stable IDs/references mapped within archive, no other-tenant IDs or auth identities. JSON UTF-8 documented field schemas and null handling; currency integer minor units with currency, dates/timezones explicit, CSV correctly escaped and spreadsheet-safe, ICS supported fields only, HTML inert/sanitized, binary files streamed unchanged when authorized. Never export secrets, password hashes, tokens, signed URLs, raw sensitive payment/response data or private counterparties' messages. Include README of formats, omissions, partial failures and fidelity. Keep existing CSV cap until verified bounded chunk/pagination. Per-domain scoped export DTOs and approved permissions (never raw database dump). Snapshot consistent where feasible; label actual cutoff and per-dataset version if not globally atomic.

Export job requests category/filter/format, actor/workspace and purpose; fresh auth for broad export, permission/field checks on generation and retrieval, revoke artifacts on access loss/erasure as required. Worker uses restricted role/tenant context, bounded stream, manifest counts/hash, atomic finalization of completed artifact. Store encrypted private temporary object, short-lived authenticated download with revocation check, avoid publicly shareable URLs, configurable expiry and delete; log only safe metadata. No email attachment of sensitive data. Audit request/completion/download/denial/purge; rate limits and job caps not commercial barriers. Statutory data rights separate verified process, no charge. Import of archive separately allowlisted/versioned and revalidates all content; never restore privileges or external identities.

## 5. Backup and restore design

Audit Neon actual backup/PITR retention, object backup/version/replication capabilities, R2 object reference integrity, encryption keys, config and region. Agree measured RPO/RTO and retention, restore owners/alerts and cost before promise. Backups encrypted, separate scoped access, retention, integrity checks and recoverable key management. No owner credentials in app/worker. Coordinate snapshots with object manifest/checksums and record version references; do not assume storage versioning enabled or snapshots globally atomic. Reconcile missing/orphan objects and provider references. Capture safe recovery checkpoint, migration version and post-snapshot erasure/revocation/suppression evidence with minimum allowed data; review legal constraints.

Drill: restore isolated approved environment, network/queue/provider/payment/collection hard-off, verify migrations/schema/grants/RLS, object hashes/references and authorized access, restore keys via secure runbook, apply current retention and post-snapshot erasure/revocation before exposure. Record elapsed recovery and data loss window, integrity and failures; no production data copied without approval. Full disaster cutover requires separate go/no-go and rollback plan; reconcile writes after checkpoint. Tenant restore: extract eligible scoped records in isolated environment and use typed reviewed merge/import commands into destination, preserve IDs where safe, conflict preview, never rewind other tenants or revive erased data. No self-service restore until proven. Regular approved drills and alerts; never claim recovery tested merely because provider offers backups.

## 6. Ownership, trash and privacy implementation

Reuse existing ownership-transfer route if verified; no second protocol. Fresh sign-in by owner, scoped expiring one-time recipient confirmation, recheck role and recipient, serialize transaction under existing owner invariant, audit; optional demote/remove old owner only after accepted new owner, never remove last. Reconcile seat caps with secure succession (no forced paid upgrade for rights action; proposed temporary transition subject to review), distinguish billing contact/contract, domain, OAuth, payment account and personal connections. Revoke stale caches and grants. Staff exceptional recovery separately approved, dual review, no support impersonation. Personal deletion current fail-closed revocation and sole-owner blockers preserved; show real status/rights routing, no artificial lockout or promise of instant external deletion.

Domain lifecycle registry: eligible soft-delete/versioned restore only, proposed 30 days when retention allows. Use canonical services and current grants; no generic trash bypass or new copy of private data. Finance corrections/void, sensitive erasure and legal hold distinct. Restore as draft/version where appropriate, verify links/cap/current permissions, no auto-publish. Expiry workers bounded, observable and restricted; never supersede HC-02 retention. Erasure invalidates eligible snapshots/archives or enforces restore-time suppression according to approved policy. No restoration of erased private records. Privacy Center routes to current verified export/rights, membership, visibility, consent and integration management; actual controller-specific requests and provider revoke states explicit.

## 7. UI, verification and operational requirements

Use shared approved Settings shell/list/wizard/status/empty components; mobile focused steps, desktop mapping table and preview, visible progress and resume, accessible mapping, errors and keyboard operation, locale-aware dates/currency. Data Center categories Import, Export, Recently deleted, History, Ownership; privacy personal route. Backup health staff-only scoped metadata, not raw dumps. No marketing claims about adapters until tested. 

Unit: mapping/normalization, safe spreadsheet cells/zip paths, manifest hashes/version/refs, consent/suppression, permissions, quota and preview version, expiry and lifecycle.
Integration: RLS across both tenants, duplicate/parallel import, rollback conflict, restricted fields, revoked access during export, artifact expiry, no secrets/log leakage, recovery and erasure reapplication, last-owner race and expired/reused invitation, provider revoke failure.
E2E: PRD DATA-01–10 as approved, phone/desktop, cancellation and free export, quota and partial state, import preview/commit/history, export/revocation, trash eligibility, ownership, privacy rights. Synthetic fixtures, no real provider actions. Independent review, exact-head CI, light/dark screenshots, performance bounds and memory for streaming large archives. No production migrations or activation in design PR.

Open decisions: supported format fidelity, exact source adapter order, import job sizes/expiry, broad-export reauth and artifact retention, RPO/RTO and actual provider coverage, domain trash eligibility, legally permitted recovery/erasure evidence, ownership billing/seat treatment, cross-workspace rights and staff procedure. Confirm legal/security review and founder approval; no surprise data sharing or spend.
