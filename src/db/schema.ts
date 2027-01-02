import { accountMetrics, postMetrics, type AccountMetric, type AnalyticsStatus, type Metrics, type PostMetric } from "../lib/social/analytics";
import type { ContactKind } from "../lib/contact-kinds";
import { adNetworks, adGoals, adStatuses, leadStatuses as adLeadStatuses, type ResultMetrics } from "../lib/ads/ads";
import type { AutoDmRule } from "../lib/social/auto-dm";
import { socialUploadLimits } from "../lib/social/upload-limits";
import { socialMediaMimes, type MediaMetadata } from "../lib/social/media";
import { socialPlatforms, type SocialPlatform } from "../lib/social/platforms";
import type { ComposerInput, DeliveryPayload, WeeklySlot } from "../lib/social/composer";
import type { LandingDefinition } from "../lib/connect-landing";
import type { RichDoc } from "../lib/rich-text";
import { blogReservedHandles } from "../lib/blog";
import { BRAND_THEMES, type BrandTheme } from "../lib/theme-registry";
import type { Audience } from "../lib/audience";
import type { AccessArea, AccessGrants, AccessLevel } from "../lib/access-areas";
import type { campaignStructures, campaignTypes } from "../lib/campaigns";
import { departmentKeys, type BudgetConfig, type OutreachConfig } from "../lib/campaign-wizard";
import type { ConnectPurpose, formVersionStatuses, responseConsentActors, responseConsentStatuses, responseContactKinds, responseLinkStatuses, responseStatuses } from "../lib/connect-data";
import { associationConsentPurposes } from "../lib/consent-purposes";
import type { FollowUpCaseState } from "../lib/follow-up-cases";
import { sql } from "drizzle-orm";
import { pgTable, type AnyPgColumn, text, timestamp, boolean, integer, bigint, uuid, primaryKey, uniqueIndex, unique, index, foreignKey, check, jsonb, doublePrecision, date, numeric, customType, smallint, time } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const users = pgTable("users", {
  id: text("id").primaryKey(), name: text("name").notNull(), email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false), image: text("image"),
  locale: text("locale"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const userProfiles = pgTable("user_profiles", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  cityRegion: text("city_region"),
  bio: text("bio"),
  // Settings rework (Dec 2026): the country beside the city or region, private to the person like the rest of the profile.
  country: text("country"),
  timeZone: text("time_zone"),
  // 0263: the personal app's Home favorites (null = the defaults) and the Home groups the person collapsed. Lists match src/lib/phone-apps.ts.
  personalFavorites: text("personal_favorites").array(),
  personalCollapsedGroups: text("personal_collapsed_groups").array().notNull().default(sql`'{}'::text[]`),
  // 0319: when the person closed the one-time welcome card on the personal Home; profiles that existed before it are marked closed.
  personalWelcomeClosedAt: timestamp("personal_welcome_closed_at", { withTimezone: true }),
  onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
  onboardingSkippedAt: timestamp("onboarding_skipped_at", { withTimezone: true }),
  /** 0350: the personal Home's "First steps". Null for accounts from before it. */
  firstSteps: text("first_steps").$type<"shown" | "hidden">(),
  nextSteps: jsonb("next_steps").$type<string[]>(),
  stepsDone: jsonb("steps_done").$type<string[]>(),
  communityCalendarHash: text("community_calendar_hash"),
  communityCalendarCreatedAt: timestamp("community_calendar_created_at", { withTimezone: true }),
  // Settings rework: the person's own photo, a small re-encoded WebP kept on the profile row so it is deleted and exported with it. The app role
  // may write the bytes but never select them in a query (column grant); only public.user_photo_read serves them, to the person and to people who share a ministry or community with them.
  photo: bytea("photo"),
  photoMime: text("photo_mime"),
  photoHash: text("photo_hash"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("user_profiles_community_calendar_hash_idx").on(t.communityCalendarHash).where(sql`${t.communityCalendarHash} is not null`),
  check("user_profile_first_steps", sql`${t.firstSteps} is null or ${t.firstSteps} in ('shown', 'hidden')`),
  check("user_profile_community_calendar", sql`(${t.communityCalendarHash} is null and ${t.communityCalendarCreatedAt} is null)
    or (${t.communityCalendarHash} is not null and ${t.communityCalendarCreatedAt} is not null and ${t.communityCalendarHash} ~ '^[0-9a-f]{64}$')`),
  check("user_profile_bio", sql`length(${t.bio}) between 1 and 500`),
  check("user_profile_time_zone", sql`length(${t.timeZone}) between 1 and 64`),
  check("user_profile_city_region", sql`${t.cityRegion} is null or length(${t.cityRegion}) between 1 and 200`),
  check("user_profile_country", sql`${t.country} is null or length(${t.country}) between 1 and 100`),
  check("user_profile_personal_favorites", sql`${t.personalFavorites} is null or (${t.personalFavorites} <@ ARRAY['bible','library','learning','notes','saved','events','serving','prayer','churches','communities','calendar','settings']::text[] and cardinality(${t.personalFavorites}) <= 12)`),
  check("user_profile_personal_collapsed", sql`${t.personalCollapsedGroups} <@ ARRAY['favorites','continueLearning','myCommunities','upcomingEvents','recentlySaved']::text[] and cardinality(${t.personalCollapsedGroups}) <= 5`),
  check("user_profile_photo", sql`(${t.photo} is null and ${t.photoMime} is null and ${t.photoHash} is null)
    or (${t.photo} is not null and ${t.photoMime} in ('image/webp', 'image/jpeg') and ${t.photoHash} ~ '^[0-9a-f]{64}$' and octet_length(${t.photo}) between 1 and 262144)`)]);
// Settings rework: one pending email change per person. Holds only a keyed hash of the new address and the code (the address is typed again to confirm), so no
// address is stored and nothing is left behind when the account is deleted. Rows older than the code's lifetime are replaced by the next request.
export const emailChangeRequests = pgTable("email_change_requests", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [check("email_change_request_hash", sql`${t.codeHash} ~ '^[0-9a-f]{64}$'`), check("email_change_request_attempts", sql`${t.attempts} between 0 and 10`)]);
// "Your data" (27 Nov): one row per self-serve export, for the rolling rate limit. Written only by public.account_export (0134); the app role has no grant.
export const accountExportRequests = pgTable("account_export_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("account_export_requests_user_idx").on(t.userId, t.requestedAt)]);
// "Your data" (27 Nov): one row per deleted account, the reference staff and the audit row use. The account row itself stays as a scrubbed
// tombstone (append-only audit logs and other people's records point at it). Written only by public.account_delete (0136); no app grant.
export const accountDeletions = pgTable("account_deletions", {
  userId: text("user_id").primaryKey().references(() => users.id),
  reference: uuid("reference").notNull().unique(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
});
// One row per running account definer (0136): the random token app.account_erase must equal, for the caller, created in this transaction.
// Written and deleted only by the account definers; no app grant. It makes the erase flag unforgeable: a value the app sets by hand matches no row.
export const accountEraseGrants = pgTable("account_erase_grants", {
  token: uuid("token").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"), userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [index("sessions_user_idx").on(t.userId)]);
export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(), accountId: text("account_id").notNull(), providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"), refreshToken: text("refresh_token"), idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }), scope: text("scope"), password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("accounts_user_idx").on(t.userId), uniqueIndex("accounts_provider_idx").on(t.providerId, t.accountId)]);
export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(), identifier: text("identifier").notNull(), value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("verifications_identifier_idx").on(t.identifier)]);
export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(), key: text("key").notNull().unique(), count: integer("count").notNull(), lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});
export const otpCooldowns = pgTable("otp_cooldowns", {
  email: text("email").primaryKey(), sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
  issuedAt: timestamp("issued_at", { withTimezone: true }).array().notNull().default(sql`ARRAY[]::timestamptz[]`),
  reservationId: uuid("reservation_id"),
});
export const roles = pgTable("roles", { id: text("id").primaryKey() });
export const workspaces = pgTable("workspaces", {
  tenantId: uuid("tenant_id").primaryKey().defaultRandom(), name: text("name").notNull(),
  brandTheme: text("brand_theme").$type<BrandTheme>().notNull().default("original"),
  // Ministry audience; null means unspecified (ministries created before it existed).
  audience: text("audience").$type<Audience>(),
  // IANA time zone name (validated by the app): CRM report periods and labels are computed in it. Existing ministries read UTC.
  timeZone: text("time_zone").notNull().default("UTC"),
  // People features (founder decision, 13 Dec 2026): Organizations and Pipelines are off until an owner or admin turns them on. They hide menus only.
  peopleOrganizations: boolean("people_organizations").notNull().default(false),
  peoplePipelines: boolean("people_pipelines").notNull().default(false),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("workspace_time_zone", sql`length(${t.timeZone}) between 1 and 64`), check("workspace_name_length", sql`length(trim(${t.name})) BETWEEN 1 AND 100`), check("workspace_brand_theme", sql`${t.brandTheme} in (${sql.raw(BRAND_THEMES.map((id) => `'${id}'`).join(", "))})`),
  check("workspace_audience", sql`${t.audience} is null or ${t.audience} in ('church', 'ministry_nonprofit', 'evangelist_missionary', 'creator')`)]);
export const workspaceMembers = pgTable("workspace_members", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  userId: text("user_id").notNull().references(() => users.id),
  roleId: text("role_id").notNull().references(() => roles.id),
  revision: uuid("revision").defaultRandom().notNull(),
  // Founder decision (25 Nov): an admin created with this flag acts like an owner for granting, changing and removing admins (never for the owner). Admin only.
  canManageAdmins: boolean("can_manage_admins").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.userId] }), index("workspace_members_user_idx").on(t.userId, t.tenantId), check("workspace_member_admins_flag", sql`${t.canManageAdmins} = false or ${t.roleId} = 'admin'`)]);
export const workspaceOwnershipOffers = pgTable("workspace_ownership_offers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  fromUserId: text("from_user_id").notNull().references(() => users.id),
  toUserId: text("to_user_id").notNull().references(() => users.id),
  fromRevision: uuid("from_revision").notNull(),
  toRevision: uuid("to_revision").notNull(),
  status: text("status").notNull().default("pending"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("workspace_ownership_one_offer").on(t.tenantId).where(sql`${t.status} = 'pending'`),
  check("workspace_ownership_distinct_members", sql`${t.fromUserId} <> ${t.toUserId}`),
  check("workspace_ownership_offer_status", sql`${t.status} in ('pending','accepted','cancelled','declined','expired','membership_changed')`),
]);
export const workspaceOwnershipGrants = pgTable("workspace_ownership_grants", {
  token: uuid("token").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  actorId: text("actor_id").notNull(),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
});
export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id"),
  // Null identifies an automatic follow-up action; application inserts still require the session actor (RLS).
  actorId: text("actor_id").references(() => users.id),
  action: text("action").notNull(), targetId: text("target_id"),
  metadata: jsonb("metadata").$type<Record<string, string>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("audit_logs_tenant_created_idx").on(t.tenantId, t.createdAt), foreignKey({ columns: [t.tenantId], foreignColumns: [workspaces.tenantId] }),
  index("retention_audit_expiry").on(t.createdAt, t.id),
  index("community_chat_mutations_idx").on(t.actorId,t.action,t.createdAt),
  check("audit_system_actor", sql`${t.actorId} is not null or ${t.action} in ('followup.case.withdraw', 'followup.case.revoke', 'community.live.auto_close', 'community.moderation_report_expire', 'newsletter.signup.confirmed', 'newsletter.unsubscribe.list', 'newsletter.unsubscribe.all', 'newsletter.withdrawal.propagated', 'community.profile_save', 'community.profile_withdraw', 'community.profile_erase', 'crm.form.submit', 'bio.message.submit', 'docs.trash.purge', 'blog.external.outcome', 'privacy.contact_decrypt', 'file.scan.blocked')`)]);
export const crmRightsRequests = pgTable("crm_rights_requests", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  handlerId: text("handler_id").references(() => users.id, { onDelete: "set null" }),
  kind: text("kind").$type<"access" | "erasure" | "correction" | "restriction" | "objection" | "portability">().notNull(),
  verification: text("verification").$type<"pending" | "verified" | "failed">().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  // Set by the trigger crm_rights_deadline_guard (0176) from received_at; the placeholder here is only to satisfy NOT NULL on insert.
  deadline: timestamp("deadline", { withTimezone: true }).notNull().$defaultFn(() => new Date()),
  outcome: text("outcome").$type<"fulfilled" | "refused" | "withdrawn">(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  // 0176: the CRM person the request is about (optional). The FK (SQL only) follows an erasure re-key to the tombstone and is nulled
  // if an import rollback deletes the person. Codes only below: never request text or identity documents.
  contactId: uuid("contact_id"),
  extensionReason: text("extension_reason").$type<"complexity" | "number_of_requests">(),
  extendedAt: timestamp("extended_at", { withTimezone: true }),
  refusalReason: text("refusal_reason").$type<"manifestly_unfounded" | "excessive" | "identity_not_verified" | "legal_exemption">(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  index("crm_rights_retention_due").on(t.closedAt, t.tenantId, t.id).where(sql`${t.closedAt} is not null`),
  index("crm_rights_requests_contact").on(t.tenantId, t.contactId).where(sql`${t.contactId} is not null`)]);

// 0427: the words of a correction a person sent from Settings, while the request is open. The register above holds codes and dates only; these go
// when the request is closed or the account is deleted. Written only by rights_correction_send; owners and admins read.
export const crmCorrectionNotes = pgTable("crm_correction_notes", {
  tenantId: uuid("tenant_id").notNull(),
  requestId: uuid("request_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  personName: text("person_name").notNull(),
  personEmail: text("person_email").notNull(),
  wrong: text("wrong").notNull(),
  shouldBe: text("should_be").notNull(),
  clientKey: uuid("client_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.requestId] }),
  uniqueIndex("crm_correction_notes_once").on(t.userId, t.clientKey),
  foreignKey({ columns: [t.tenantId, t.requestId], foreignColumns: [crmRightsRequests.tenantId, crmRightsRequests.id], name: "crm_correction_notes_request_fk" }).onDelete("cascade"),
  check("crm_correction_notes_words", sql`length(${t.wrong}) between 1 and 1000 and length(${t.shouldBe}) between 1 and 1000`),
]);

export const crmRightsRetentionRuns = pgTable("crm_rights_retention_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  succeeded: boolean("succeeded").notNull(),
  rightsDeleted: integer("rights_deleted").notNull(),
}, (t) => [
  check("crm_rights_retention_runs_rights_deleted_check", sql`${t.rightsDeleted} between 0 and 1000`),
]);
export const authSchema = { user: users, session: sessions, account: accounts, verification: verifications, rateLimit: rateLimits };

// A campaign belongs to its parent workspace; it never creates another tenant.
export const campaigns = pgTable("campaigns", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  ownerUserId: text("owner_user_id").notNull().references(() => users.id),
  type: text("type").$type<typeof campaignTypes[number]>().notNull(),
  status: text("status").$type<"draft" | "active">().notNull().default("draft"),
  name: text("name").notNull(), description: text("description"), mission: text("mission"),
  country: text("country"), cityRegion: text("city_region"),
  startDate: date("start_date"), endDate: date("end_date"), timeZone: text("time_zone"),
  structure: text("structure").$type<typeof campaignStructures[number]>(),
  idempotencyKey: text("idempotency_key").notNull(), fingerprint: text("fingerprint").notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  // The wizard's tools, deciding what the project page shows; null (made without the wizard) shows everything. Owners and admins change them (0325).
  tools: text("tools").array(),
  // Optional cover image or logo, carried over from the wizard draft's cover when the draft is finished.
  coverFileId: uuid("cover_file_id").references((): AnyPgColumn => campaignFiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("campaigns_tenant_idempotency_idx").on(t.tenantId, t.idempotencyKey),
  index("campaigns_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
  index("campaigns_tenant_owner_idx").on(t.tenantId, t.ownerUserId),
  check("campaign_type", sql`${t.type} in ('evangelistic_crusade', 'mission_trip', 'conference', 'local_outreach', 'fundraiser', 'church_planting', 'course_launch', 'custom_project')`),
  check("campaign_status", sql`${t.status} in ('draft', 'active')`),
  check("campaign_name", sql`length(btrim(${t.name})) between 1 and 200 and ${t.name} = btrim(${t.name})`),
  check("campaign_description", sql`length(${t.description}) <= 5000`),
  check("campaign_mission", sql`length(${t.mission}) <= 5000`),
  check("campaign_country", sql`length(${t.country}) between 1 and 100`),
  check("campaign_city_region", sql`length(${t.cityRegion}) between 1 and 200`),
  check("campaign_time_zone", sql`length(${t.timeZone}) between 1 and 100`),
  check("campaign_dates", sql`${t.endDate} >= ${t.startDate}`),
  check("campaign_structure", sql`${t.structure} in ('single', 'multi', 'online_hybrid')`),
  check("campaign_tools", sql`cardinality(${t.tools}) <= 18`),
  check("campaign_idempotency_key", sql`length(${t.idempotencyKey}) between 1 and 200 and ${t.idempotencyKey} ~ '^[A-Za-z0-9._:-]+$'`),
  check("campaign_fingerprint", sql`${t.fingerprint} ~ '^[a-f0-9]{64}$'`),
]);

// CW-03 to CW-05: the private wizard draft behind a campaign. Steps 1 to 3 are columns, steps 4 to 7 are stored as intent only. Nothing reads
// budget or outreach to act outwardly. A finished draft links the campaign it created.
export const campaignDrafts = pgTable("campaign_drafts", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  createdBy: text("created_by").notNull().references(() => users.id),
  clientKey: text("client_key").notNull(),
  status: text("status").$type<"draft" | "finished" | "discarded">().notNull().default("draft"),
  version: integer("version").notNull().default(1),
  currentStep: integer("current_step").notNull().default(1),
  type: text("type").$type<typeof campaignTypes[number]>(),
  name: text("name"), description: text("description"), mission: text("mission"),
  country: text("country"), cityRegion: text("city_region"),
  startDate: date("start_date"), endDate: date("end_date"), timeZone: text("time_zone"),
  structure: text("structure").$type<typeof campaignStructures[number]>(),
  departments: text("departments").array().notNull().default(sql`'{}'::text[]`),
  modules: text("modules").array().notNull().default(sql`'{}'::text[]`),
  budget: jsonb("budget").$type<BudgetConfig>().notNull(),
  outreach: jsonb("outreach").$type<OutreachConfig>().notNull(),
  campaignId: uuid("campaign_id"), finishedAt: timestamp("finished_at", { withTimezone: true }),
  coverFileId: uuid("cover_file_id").references((): AnyPgColumn => campaignFiles.id, { onDelete: "set null" }),
  // The one unpublished registration form Finish created when Public Campaign Registration was on (a record of the CRM forms module). Set only by the
  // finishing update; its composite reference to forms is deferred to the end of that transaction, so it is added in the migration, not declared here.
  registrationFormId: uuid("registration_form_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  uniqueIndex("campaign_drafts_client_key_idx").on(t.tenantId, t.createdBy, t.clientKey),
  uniqueIndex("campaign_drafts_campaign_idx").on(t.tenantId, t.campaignId).where(sql`${t.campaignId} is not null`),
  index("campaign_drafts_tenant_idx").on(t.tenantId, t.status, t.updatedAt),
  check("campaign_draft_status", sql`${t.status} in ('draft', 'finished', 'discarded')`),
  check("campaign_draft_version", sql`${t.version} >= 1`),
  check("campaign_draft_step", sql`${t.currentStep} between 1 and 8`),
  check("campaign_draft_type", sql`${t.type} is null or ${t.type} in ('evangelistic_crusade', 'mission_trip', 'conference', 'local_outreach', 'fundraiser', 'church_planting', 'course_launch', 'custom_project')`),
  check("campaign_draft_name", sql`${t.name} is null or (length(btrim(${t.name})) between 1 and 200 and ${t.name} = btrim(${t.name}))`),
  check("campaign_draft_text", sql`length(${t.description}) <= 5000 and length(${t.mission}) <= 5000 and length(${t.country}) between 1 and 100 and length(${t.cityRegion}) between 1 and 200 and length(${t.timeZone}) between 1 and 100`),
  check("campaign_draft_dates", sql`${t.endDate} >= ${t.startDate}`),
  check("campaign_draft_structure", sql`${t.structure} in ('single', 'multi', 'online_hybrid')`),
  check("campaign_draft_client_key", sql`length(${t.clientKey}) between 1 and 200 and ${t.clientKey} ~ '^[A-Za-z0-9._:-]+$'`),
  check("campaign_draft_lists", sql`cardinality(${t.departments}) <= 13 and cardinality(${t.modules}) <= 18`),
  check("campaign_draft_json", sql`jsonb_typeof(${t.budget}) = 'object' and jsonb_typeof(${t.outreach}) = 'object'`),
  // A finished draft names its campaign; no other state does. A finished draft is complete: it has a type and a name.
  check("campaign_draft_finished", sql`(${t.status} = 'finished') = (${t.campaignId} is not null and ${t.finishedAt} is not null) and (${t.status} <> 'finished' or (${t.type} is not null and ${t.name} is not null))`),
]);
// The optional cover image or logo of a draft (and of the campaign it becomes). Same scanned-upload states as event covers: pending, uploaded,
// quarantined, ready. Only a ready, unretired file can be a cover. Storage objects of replaced covers are not cleaned up yet (see the acceptance record).
export const campaignFiles = pgTable("campaign_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  draftId: uuid("draft_id").notNull(),
  uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
  key: text("key").notNull().unique(),
  kind: text("kind", { enum: ["cover"] }).notNull().default("cover"),
  name: text("name").notNull(),
  mime: text("mime", { enum: ["image/jpeg", "image/png", "image/webp"] }).notNull(),
  size: integer("size").notNull(),
  checksum: text("checksum").notNull(),
  status: text("status", { enum: ["pending", "uploaded", "quarantined", "ready"] }).notNull().default("pending"),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.draftId], foreignColumns: [campaignDrafts.tenantId, campaignDrafts.id] }),
  index("campaign_files_draft_idx").on(t.tenantId, t.draftId),
  check("campaign_file_kind", sql`${t.kind} = 'cover'`),
  check("campaign_file_mime", sql`${t.mime} in ('image/jpeg','image/png','image/webp')`),
  check("campaign_file_name", sql`length(btrim(${t.name})) between 1 and 200`),
  check("campaign_file_size", sql`${t.size} between 1 and 10485760`),
  check("campaign_file_checksum", sql`${t.checksum} ~ '^[a-f0-9]{64}$'`),
  check("campaign_file_status", sql`${t.status} in ('pending','uploaded','quarantined','ready')`),
  check("campaign_file_key", sql`${t.key} = 'workspaces/' || ${t.tenantId}::text || '/campaign-drafts/' || ${t.draftId}::text || '/files/' || ${t.id}::text`),
]);
// Department leaders and members of a draft. People are existing ministry members; a CRM contact is never referenced here.
export const campaignDraftAssignments = pgTable("campaign_draft_assignments", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), draftId: uuid("draft_id").notNull(),
  userId: text("user_id").notNull(), department: text("department").notNull(), role: text("role").$type<"leader" | "member">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.draftId], foreignColumns: [campaignDrafts.tenantId, campaignDrafts.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  uniqueIndex("campaign_draft_assignments_unique_idx").on(t.tenantId, t.draftId, t.department, t.userId),
  index("campaign_draft_assignments_user_idx").on(t.tenantId, t.userId),
  check("campaign_draft_assignment_role", sql`${t.role} in ('leader', 'member')`),
  check("campaign_draft_assignment_department", sql`${t.department} in ('campaign_leadership', 'church_mobilization', 'evangelistic_outreach', 'prayer_intercession', 'marketing_media', 'logistics_equipment', 'finance_fundraising', 'volunteers', 'counseling', 'discipleship_follow_up', 'worship_production', 'security_medical', 'transportation_hospitality')`),
]);

// CW-06 (founder decision Q8, 25 Nov): the campaign's post-creation setup checklist stores completion per item. A row is the last choice a person made;
// items that tick themselves from the draft are worked out when the checklist is read and are not stored.
export const campaignChecklistItems = pgTable("campaign_checklist_items", {
  tenantId: uuid("tenant_id").notNull(), campaignId: uuid("campaign_id").notNull(), item: text("item").notNull(),
  done: boolean("done").notNull(), doneBy: text("done_by").references(() => users.id), doneAt: timestamp("done_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.campaignId, t.item] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  check("campaign_checklist_item", sql`${t.item} in ('assign_leaders', 'confirm_venues', 'define_budget', 'connect_payments', 'publish_registration', 'configure_qr', 'assign_counseling', 'invite_churches', 'create_events')`),
  check("campaign_checklist_done", sql`(${t.done} and ${t.doneBy} is not null and ${t.doneAt} is not null) or (not ${t.done} and ${t.doneBy} is null and ${t.doneAt} is null)`),
]);

// Campaign boards and tasks (founder approval, 26 Nov; PRD "Departments locked to campaign-scoped boards"). One Kanban board per campaign department
// plus one campaign-wide board ("general"); boards are created the first time a task is added to them. Tasks move through three fixed columns.
// Milestones belong to the campaign or to one board. None of this references a CRM contact or extends CRM-05 crm_tasks.
export const campaignBoards = pgTable("campaign_boards", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), campaignId: uuid("campaign_id").notNull(),
  department: text("department").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  uniqueIndex("campaign_boards_department_idx").on(t.tenantId, t.campaignId, t.department),
  uniqueIndex("campaign_boards_campaign_id_idx").on(t.tenantId, t.campaignId, t.id),
  check("campaign_board_department", sql`${t.department} in ('general', 'campaign_leadership', 'church_mobilization', 'evangelistic_outreach', 'prayer_intercession', 'marketing_media', 'logistics_equipment', 'finance_fundraising', 'volunteers', 'counseling', 'discipleship_follow_up', 'worship_production', 'security_medical', 'transportation_hospitality')`),
]);
export const campaignMilestones = pgTable("campaign_milestones", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), campaignId: uuid("campaign_id").notNull(),
  boardId: uuid("board_id"),
  title: text("title").notNull(), dueDate: date("due_date"),
  reachedAt: timestamp("reached_at", { withTimezone: true }), reachedBy: text("reached_by").references(() => users.id),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  foreignKey({ name: "campaign_milestones_board_fk", columns: [t.tenantId, t.campaignId, t.boardId], foreignColumns: [campaignBoards.tenantId, campaignBoards.campaignId, campaignBoards.id] }).onDelete("cascade"),
  uniqueIndex("campaign_milestones_campaign_id_idx").on(t.tenantId, t.campaignId, t.id),
  index("campaign_milestones_campaign_idx").on(t.tenantId, t.campaignId, t.dueDate),
  check("campaign_milestone_title", sql`length(btrim(${t.title})) between 1 and 200 and ${t.title} = btrim(${t.title})`),
  check("campaign_milestone_reached", sql`(${t.reachedAt} is null) = (${t.reachedBy} is null)`),
  check("campaign_milestone_version", sql`${t.version} >= 1`),
]);
export const campaignTasks = pgTable("campaign_tasks", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), campaignId: uuid("campaign_id").notNull(),
  boardId: uuid("board_id").notNull(), milestoneId: uuid("milestone_id"),
  title: text("title").notNull(), notes: text("notes").notNull().default(""),
  status: text("status").$type<"todo" | "in_progress" | "done">().notNull().default("todo"),
  position: integer("position").notNull().default(0),
  // A ministry member who can write campaigns; checked by the insert/update policies, not a foreign key, so a member leaving keeps the task.
  assigneeId: text("assignee_id"),
  dueDate: date("due_date"),
  completedAt: timestamp("completed_at", { withTimezone: true }), completedBy: text("completed_by").references(() => users.id),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  foreignKey({ name: "campaign_tasks_board_fk", columns: [t.tenantId, t.campaignId, t.boardId], foreignColumns: [campaignBoards.tenantId, campaignBoards.campaignId, campaignBoards.id] }).onDelete("cascade"),
  foreignKey({ name: "campaign_tasks_milestone_fk", columns: [t.tenantId, t.campaignId, t.milestoneId], foreignColumns: [campaignMilestones.tenantId, campaignMilestones.campaignId, campaignMilestones.id] }),
  index("campaign_tasks_board_idx").on(t.tenantId, t.boardId, t.status, t.position),
  index("campaign_tasks_campaign_idx").on(t.tenantId, t.campaignId, t.status),
  index("campaign_tasks_milestone_idx").on(t.tenantId, t.milestoneId),
  check("campaign_task_title", sql`length(btrim(${t.title})) between 1 and 200 and ${t.title} = btrim(${t.title})`),
  check("campaign_task_notes", sql`length(${t.notes}) <= 5000`),
  check("campaign_task_status", sql`${t.status} in ('todo', 'in_progress', 'done')`),
  check("campaign_task_position", sql`${t.position} >= 0`),
  check("campaign_task_done", sql`(${t.status} = 'done') = (${t.completedAt} is not null) and (${t.completedAt} is null) = (${t.completedBy} is null)`),
  check("campaign_task_version", sql`${t.version} >= 1`),
]);

// Campaign budgets (PRD "What Happens After Clicking Finish?", item 4; launch scope rows 2 and 3). Record keeping only: no money moves, no provider.
// One budget line per campaign and category (planned cents) and the campaign's expenses (spent cents). Money is bigint cents in one two-decimal
// currency per campaign (the server uses the wizard's budget currency), bounded like fundraising. None of this references a CRM contact.
const budgetCategorySql = sql.raw(`'venue', 'equipment_production', 'marketing_media', 'printing_materials', 'travel_transport', 'accommodation', 'hospitality_food', 'volunteers_staff', 'security_medical', 'administration', 'other'`);
const budgetCurrencySql = sql.raw(`'USD','EUR','GBP','CAD','AUD','NZD','CHF','ZAR','BRL','MXN','INR','PHP','KES','NGN','GHS','RON'`);
export const campaignBudgetLines = pgTable("campaign_budget_lines", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), campaignId: uuid("campaign_id").notNull(),
  category: text("category").notNull(),
  plannedCents: bigint("planned_cents", { mode: "bigint" }).notNull(), currency: text("currency").notNull(),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  uniqueIndex("campaign_budget_lines_category_idx").on(t.tenantId, t.campaignId, t.category),
  check("campaign_budget_line_category", sql`${t.category} in (${budgetCategorySql})`),
  check("campaign_budget_line_currency", sql`${t.currency} in (${budgetCurrencySql})`),
  check("campaign_budget_line_planned", sql`${t.plannedCents} between 0 and 1000000000000`),
  check("campaign_budget_line_version", sql`${t.version} >= 1`),
]);
export const campaignExpenses = pgTable("campaign_expenses", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), campaignId: uuid("campaign_id").notNull(),
  spentOn: date("spent_on").notNull(), category: text("category").notNull(),
  amountCents: bigint("amount_cents", { mode: "bigint" }).notNull(), currency: text("currency").notNull(),
  description: text("description").notNull(), payee: text("payee"), reference: text("reference"),
  recordedBy: text("recorded_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  index("campaign_expenses_campaign_idx").on(t.tenantId, t.campaignId, t.spentOn),
  check("campaign_expense_category", sql`${t.category} in (${budgetCategorySql})`),
  check("campaign_expense_currency", sql`${t.currency} in (${budgetCurrencySql})`),
  check("campaign_expense_amount", sql`${t.amountCents} between 1 and 1000000000000`),
  check("campaign_expense_description", sql`length(btrim(${t.description})) between 1 and 200 and ${t.description} = btrim(${t.description})`),
  check("campaign_expense_payee", sql`length(btrim(${t.payee})) between 1 and 120`),
  check("campaign_expense_reference", sql`length(btrim(${t.reference})) between 1 and 120`),
  check("campaign_expense_version", sql`${t.version} >= 1`),
]);

export const ministryExpenses = pgTable("ministry_expenses", {
  recordedBy: text("recorded_by").references(() => users.id),
  payee: text("payee"),
  reference: text("reference"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id"),
  spentOn: date("spent_on").notNull(),
  category: text("category").notNull(),
  note: text("note"),
  amountCents: bigint("amount_cents", { mode: "bigint" }).notNull(),
  currency: text("currency").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  fingerprint: text("fingerprint").notNull(),
  version: integer("version").notNull().default(1),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  uniqueIndex("ministry_expenses_idempotency_idx").on(t.tenantId, t.idempotencyKey),
  index("ministry_expenses_spent_idx").on(t.tenantId, t.spentOn, t.id),
  index("ministry_expenses_campaign_idx").on(t.tenantId, t.campaignId, t.spentOn),
  check("ministry_expense_currency", sql`${t.currency} in (${budgetCurrencySql})`),
  check("ministry_expense_amount", sql`${t.amountCents} between 1 and 1000000000000`),
  check("ministry_expense_category", sql`length(btrim(${t.category})) between 1 and 80`),
  check("ministry_expense_note", sql`length(${t.note}) <= 500`),
  check("ministry_expense_version", sql`${t.version} >= 1`),
]);

// CW-05 (founder decision Q2, 25 Nov): a person is placed in a department by an invitation they must accept. Pending, accepted, declined and revoked
// are stored; expired is derived from `expiresAt` (14 days). An invitation is for an existing ministry member (kind member) or for an email address
// (kind email); accepting an email invitation adds the person to the ministry in the inert campaign_guest role. Only the hash of the link token is kept.
export const campaignDraftInvitations = pgTable("campaign_draft_invitations", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), draftId: uuid("draft_id").notNull(),
  department: text("department").notNull(), role: text("role").$type<"leader" | "member">().notNull(),
  kind: text("kind").$type<"member" | "email">().notNull(), userId: text("user_id"), email: text("email"),
  tokenHash: text("token_hash").notNull().unique(),
  status: text("status").$type<"pending" | "accepted" | "revoked">().notNull().default("pending"),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull().default(sql`now() + interval '14 days'`),
  respondedAt: timestamp("responded_at", { withTimezone: true }), acceptedBy: text("accepted_by").references(() => users.id),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.draftId], foreignColumns: [campaignDrafts.tenantId, campaignDrafts.id] }),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  uniqueIndex("campaign_draft_invitations_open_idx").on(t.tenantId, t.draftId, t.department, sql`coalesce(${t.userId}, ${t.email})`).where(sql`${t.status} = 'pending'`),
  index("campaign_draft_invitations_draft_idx").on(t.tenantId, t.draftId, t.status),
  check("campaign_invitation_role", sql`${t.role} in ('leader', 'member')`),
  check("campaign_invitation_department", sql`${t.department} in ('campaign_leadership', 'church_mobilization', 'evangelistic_outreach', 'prayer_intercession', 'marketing_media', 'logistics_equipment', 'finance_fundraising', 'volunteers', 'counseling', 'discipleship_follow_up', 'worship_production', 'security_medical', 'transportation_hospitality')`),
  check("campaign_invitation_target", sql`(${t.kind} = 'member' and ${t.userId} is not null and ${t.email} is null) or (${t.kind} = 'email' and ${t.userId} is null and ${t.email} is not null and ${t.email} = lower(btrim(${t.email})) and length(${t.email}) between 3 and 254 and ${t.email} ~ '^[^@[:space:]]+@[^@[:space:]]+$')`),
  check("campaign_invitation_status", sql`${t.status} in ('pending', 'accepted', 'revoked') and ((${t.status} = 'pending') = (${t.respondedAt} is null)) and ((${t.status} = 'accepted') = (${t.acceptedBy} is not null))`),
  check("campaign_invitation_token", sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`),
  check("campaign_invitation_expiry", sql`${t.expiresAt} = ${t.createdAt} + interval '14 days'`),
]);

export const contacts = pgTable("contacts", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  erasedAt: timestamp("erased_at", { withTimezone: true }),
  id: uuid("id").notNull().defaultRandom(), name: text("name").notNull(), notes: text("notes").notNull().default(""),
  // Initial routing for a person created from a hosted CRM form.
  formOwnerId: text("form_owner_id").references(() => users.id, { onDelete: "set null" }),
  formLabels: text("form_labels").array().notNull().default(sql`ARRAY[]::text[]`),
  // Kind of person (member, visitor, donor): set by hand only; a label that says nothing about gifts.
  kinds: text("kinds").array().$type<ContactKind[]>().notNull().default(sql`ARRAY[]::text[]`),
  // Display-name key for duplicate suggestions only; never an identity or merge key.
  normalizedName: text("normalized_name").notNull().generatedAlwaysAs(sql`lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))`),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }), index("contacts_tenant_name_idx").on(t.tenantId, t.name, t.id),
  index("contacts_tenant_normalized_name_idx").on(t.tenantId, t.normalizedName), index("contacts_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
  check("contact_version", sql`${t.version} >= 1`),
  check("contact_kinds", sql`${t.kinds} <@ ARRAY['member', 'visitor', 'donor']::text[] and cardinality(${t.kinds}) <= 3`),
  check("contact_name_length", sql`length(trim(${t.name})) between 1 and 100`), check("contact_notes_length", sql`length(${t.notes}) <= 5000`)]);
// 0176, Art. 18: a CRM person marked restricted. While a row exists, mayContact refuses every purpose and channel. Who set it is in the
// audit log (contact.restrict / contact.unrestrict), so no user id is stored here.
export const crmContactRestrictions = pgTable("crm_contact_restrictions", {
  tenantId: uuid("tenant_id").notNull(),
  contactId: uuid("contact_id").notNull(),
  restrictedAt: timestamp("restricted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.contactId] }),
  foreignKey({ name: "crm_contact_restrictions_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade").onUpdate("cascade")]);
// HC-DEC5: values are application-sealed envelopes (crm-contact-crypto.ts); duplicate checks and search use keyed
// fingerprints. The id is chosen by the application before sealing because the envelope binds it.
export const contactIdentifiers = pgTable("contact_identifiers", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull(), contactId: uuid("contact_id").notNull(),
  kind: text("kind").$type<"email" | "phone" | "social">().notNull(),
  valueEnvelope: jsonb("value_envelope").notNull(), lookupHash: text("lookup_hash").notNull(), searchHash: text("search_hash"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  uniqueIndex("identifiers_tenant_kind_lookup_idx").on(t.tenantId, t.kind, t.lookupHash),
  index("identifiers_tenant_kind_search_idx").on(t.tenantId, t.kind, t.searchHash).where(sql`${t.searchHash} is not null`),
  uniqueIndex("identifiers_tenant_contact_kind_idx").on(t.tenantId, t.contactId, t.kind),
  check("identifier_kind", sql`${t.kind} in ('email', 'phone', 'social')`),
  check("identifier_envelope", sql`jsonb_typeof(${t.valueEnvelope}) = 'object' and ${t.valueEnvelope}->>'purpose' = 'crm-identifier' and ${t.valueEnvelope}->>'version' = '1' and ${t.valueEnvelope}->>'binding' = 'crm-identifier:' || ${t.id}::text || ':' || ${t.kind} and octet_length(${t.valueEnvelope}::text) <= 4000`),
  check("identifier_fingerprints", sql`${t.lookupHash} ~ '^v[1-9]:[a-f0-9]{64}$' and (${t.searchHash} is null or ${t.searchHash} ~ '^v[1-9]:[a-f0-9]{64}$') and (${t.kind} <> 'social' or ${t.searchHash} is null)`)]);
export const contactIdentifiersUnsealed = pgTable("contact_identifiers_unsealed", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull(), contactId: uuid("contact_id").notNull(),
  kind: text("kind").notNull(), value: text("value").notNull(),
  movedAt: timestamp("moved_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }), index("contact_identifiers_unsealed_contact_idx").on(t.tenantId, t.contactId)]);
export const contactConsents = pgTable("contact_consents", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), contactId: uuid("contact_id"),
  recordedBy: text("recorded_by").references(() => users.id),
  purpose: text("purpose").notNull(), noticeVersion: text("notice_version").notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  redactedAt: timestamp("redacted_at", { withTimezone: true }),
  channel: text("channel").$type<"email" | "sms" | "social">(),
  status: text("status").$type<"granted" | "withdrawn" | "unknown">().notNull(),
  source: text("source"), evidence: text("evidence"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  index("consents_tenant_contact_time_idx").on(t.tenantId, t.contactId, t.occurredAt),
  check("consent_channel", sql`${t.channel} in ('email', 'sms', 'social')`), check("consent_status", sql`${t.status} in ('granted', 'withdrawn', 'unknown')`),
  check("consent_source_length", sql`length(trim(${t.source})) between 1 and 200`), check("consent_evidence_length", sql`length(trim(${t.evidence})) between 1 and 2000`),
  // CRM-07 adds messaging, form follow-up and newsletter: separate opt-ins, never one bundled box.
  check("consent_purpose", sql`${t.purpose} in ('marketing', 'outreach_follow_up', 'event_administration', 'account_communications', 'legacy_unspecified', 'messaging', 'form_follow_up', 'newsletter', 'church_referral_follow_up')`),
  check("consent_occurrence_bound", sql`${t.occurredAt} <= ${t.recordedAt} + interval '5 minutes'`),
  check("consent_notice_version", sql`${t.noticeVersion} in ('notice-v1', 'legacy-unversioned', 'connect-immutable', 'subject-withdrawal', 'newsletter-subject-v1', 'ad-lead-form-v1', 'church-referral-v1')`),
  check("consent_redaction", sql`(${t.redactedAt} is null and ${t.contactId} is not null and ${t.channel} is not null and ${t.source} is not null and ${t.evidence} is not null) or (${t.redactedAt} is not null and ${t.channel} is null and ${t.source} is null and ${t.evidence} is null and ${t.recordedBy} is null)`)]);
// CRM-01: organizations and explicit, tenant-scoped person-organization links.
export const companies = pgTable("companies", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(), name: text("name").notNull(),
  normalizedName: text("normalized_name").notNull().generatedAlwaysAs(sql`lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))`),
  // Normalized registrable host (no scheme, www, port or path). Unique per tenant when present.
  domain: text("domain"), description: text("description").notNull().default(""),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("companies_tenant_domain_idx").on(t.tenantId, t.domain).where(sql`${t.domain} is not null`),
  index("companies_tenant_name_idx").on(t.tenantId, t.normalizedName, t.id),
  index("companies_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
  check("company_name_length", sql`length(btrim(${t.name})) between 1 and 100 and ${t.name} = btrim(${t.name})`),
  check("company_description_length", sql`length(${t.description}) <= 2000`),
  check("company_domain_format", sql`${t.domain} is null or (length(${t.domain}) <= 253 and ${t.domain} ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$')`),
  check("company_version", sql`${t.version} >= 1`)]);
export const contactCompanyLinks = pgTable("contact_company_links", {
  tenantId: uuid("tenant_id").notNull(), contactId: uuid("contact_id").notNull(), companyId: uuid("company_id").notNull(),
  title: text("title").notNull().default(""), isPrimary: boolean("is_primary").notNull().default(false),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.contactId, t.companyId] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
  uniqueIndex("company_links_one_primary_idx").on(t.tenantId, t.contactId).where(sql`${t.isPrimary}`),
  index("company_links_tenant_company_idx").on(t.tenantId, t.companyId, t.contactId),
  check("company_link_title_length", sql`length(${t.title}) <= 100 and ${t.title} = btrim(${t.title})`)]);
// CRM-03: tenant-scoped custom field definitions and typed values for people and companies.
export const crmObjectTypes = ["person", "company"] as const;
export const crmFieldTypes = ["text", "number", "date", "boolean", "select", "multi_select", "relation"] as const;
export type CrmFieldOption = { value: string; label: string };
export const crmFieldDefinitions = pgTable("crm_field_definitions", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  objectType: text("object_type").$type<typeof crmObjectTypes[number]>().notNull(),
  // Stable machine key: immutable after creation (column grant + trigger).
  key: text("key").notNull(), label: text("label").notNull(), description: text("description").notNull().default(""),
  type: text("type").$type<typeof crmFieldTypes[number]>().notNull(),
  required: boolean("required").notNull().default(false),
  options: jsonb("options").$type<CrmFieldOption[]>().notNull().default([]),
  relationTarget: text("relation_target").$type<typeof crmObjectTypes[number]>(),
  position: integer("position").notNull().default(0),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("crm_fields_tenant_object_key_idx").on(t.tenantId, t.objectType, t.key),
  // Lets values reference (tenant, field, object type) so a value can never cross object types.
  uniqueIndex("crm_fields_tenant_id_object_idx").on(t.tenantId, t.id, t.objectType),
  index("crm_fields_tenant_object_position_idx").on(t.tenantId, t.objectType, t.position),
  check("crm_field_object_type", sql`${t.objectType} in ('person', 'company')`),
  check("crm_field_type", sql`${t.type} in ('text', 'number', 'date', 'boolean', 'select', 'multi_select', 'relation')`),
  check("crm_field_key", sql`${t.key} ~ '^[a-z][a-z0-9_]{0,39}$'`),
  check("crm_field_label", sql`length(btrim(${t.label})) between 1 and 60 and ${t.label} = btrim(${t.label})`),
  check("crm_field_description", sql`length(${t.description}) <= 280`),
  check("crm_field_relation_target", sql`(${t.type} = 'relation') = (${t.relationTarget} is not null) and (${t.relationTarget} is null or ${t.relationTarget} in ('person', 'company'))`),
  check("crm_field_options", sql`jsonb_typeof(${t.options}) = 'array' and jsonb_array_length(${t.options}) <= 50 and (${t.type} in ('select', 'multi_select')) = (jsonb_array_length(${t.options}) > 0)`),
  check("crm_field_version", sql`${t.version} >= 1`)]);
export const crmFieldValues = pgTable("crm_field_values", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  fieldId: uuid("field_id").notNull(), objectType: text("object_type").$type<typeof crmObjectTypes[number]>().notNull(),
  contactId: uuid("contact_id"), companyId: uuid("company_id"),
  valueText: text("value_text"), valueNumber: doublePrecision("value_number"), valueDate: date("value_date", { mode: "string" }),
  valueBoolean: boolean("value_boolean"), valueOptions: text("value_options").array(),
  relationContactId: uuid("relation_contact_id"), relationCompanyId: uuid("relation_company_id"),
  updatedBy: text("updated_by").notNull().references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.fieldId, t.objectType], foreignColumns: [crmFieldDefinitions.tenantId, crmFieldDefinitions.id, crmFieldDefinitions.objectType] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
  foreignKey({ columns: [t.tenantId, t.relationContactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ columns: [t.tenantId, t.relationCompanyId], foreignColumns: [companies.tenantId, companies.id] }),
  uniqueIndex("crm_values_contact_field_idx").on(t.tenantId, t.contactId, t.fieldId).where(sql`${t.contactId} is not null`),
  uniqueIndex("crm_values_company_field_idx").on(t.tenantId, t.companyId, t.fieldId).where(sql`${t.companyId} is not null`),
  index("crm_values_tenant_field_idx").on(t.tenantId, t.fieldId),
  index("crm_values_relation_contact_idx").on(t.tenantId, t.relationContactId).where(sql`${t.relationContactId} is not null`),
  check("crm_value_record", sql`(${t.objectType} = 'person' and ${t.contactId} is not null and ${t.companyId} is null) or (${t.objectType} = 'company' and ${t.companyId} is not null and ${t.contactId} is null)`),
  check("crm_value_single", sql`num_nonnulls(${t.valueText}, ${t.valueNumber}, ${t.valueDate}, ${t.valueBoolean}, ${t.valueOptions}, ${t.relationContactId}, ${t.relationCompanyId}) = 1`),
  check("crm_value_text_length", sql`${t.valueText} is null or length(${t.valueText}) between 1 and 500`)]);
// Saved list views. owner_user_id NULL = shared with the workspace; otherwise personal.
export const crmSavedViews = pgTable("crm_saved_views", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  objectType: text("object_type").$type<typeof crmObjectTypes[number]>().notNull(),
  name: text("name").notNull(), ownerUserId: text("owner_user_id").references(() => users.id),
  state: jsonb("state").$type<Record<string, unknown>>().notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  index("crm_views_tenant_object_idx").on(t.tenantId, t.objectType, t.ownerUserId),
  check("crm_view_object_type", sql`${t.objectType} in ('person', 'company')`),
  check("crm_view_name", sql`length(btrim(${t.name})) between 1 and 60 and ${t.name} = btrim(${t.name})`),
  check("crm_view_state", sql`jsonb_typeof(${t.state}) = 'object' and octet_length(${t.state}::text) <= 16384`),
  check("crm_view_version", sql`${t.version} >= 1`)]);
// CRM-04: tenant pipelines, ordered stages with terminal kinds, and opportunities (deals).
export const crmStageKinds = ["open", "won", "lost"] as const;
export const crmStageColors = ["neutral", "primary", "success", "warning", "destructive"] as const;
export const crmPipelines = pgTable("crm_pipelines", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(), isDefault: boolean("is_default").notNull().default(false),
  position: integer("position").notNull().default(0),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  // At most one live default pipeline per workspace.
  uniqueIndex("crm_pipelines_one_default_idx").on(t.tenantId).where(sql`${t.isDefault} and ${t.archivedAt} is null`),
  index("crm_pipelines_tenant_position_idx").on(t.tenantId, t.position),
  check("crm_pipeline_name", sql`length(btrim(${t.name})) between 1 and 60 and ${t.name} = btrim(${t.name})`),
  check("crm_pipeline_default_live", sql`not (${t.isDefault} and ${t.archivedAt} is not null)`),
  check("crm_pipeline_version", sql`${t.version} >= 1`)]);
export const crmPipelineStages = pgTable("crm_pipeline_stages", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), pipelineId: uuid("pipeline_id").notNull(),
  // Stable machine key: immutable after creation (column grant + trigger).
  key: text("key").notNull(), name: text("name").notNull(),
  kind: text("kind").$type<typeof crmStageKinds[number]>().notNull().default("open"),
  probability: integer("probability"), color: text("color").$type<typeof crmStageColors[number]>().notNull().default("neutral"),
  position: integer("position").notNull().default(0),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  // Opportunities reference (tenant, pipeline, stage) so a deal's stage always belongs to its pipeline.
  uniqueIndex("crm_stages_tenant_pipeline_id_idx").on(t.tenantId, t.pipelineId, t.id),
  uniqueIndex("crm_stages_pipeline_key_idx").on(t.tenantId, t.pipelineId, t.key),
  index("crm_stages_pipeline_position_idx").on(t.tenantId, t.pipelineId, t.position),
  foreignKey({ columns: [t.tenantId, t.pipelineId], foreignColumns: [crmPipelines.tenantId, crmPipelines.id] }),
  check("crm_stage_key", sql`${t.key} ~ '^[a-z][a-z0-9_]{0,39}$'`),
  check("crm_stage_name", sql`length(btrim(${t.name})) between 1 and 60 and ${t.name} = btrim(${t.name})`),
  check("crm_stage_kind", sql`${t.kind} in ('open', 'won', 'lost')`),
  check("crm_stage_probability", sql`${t.probability} is null or ${t.probability} between 0 and 100`),
  check("crm_stage_color", sql`${t.color} in ('neutral', 'primary', 'success', 'warning', 'destructive')`),
  check("crm_stage_version", sql`${t.version} >= 1`)]);
export const opportunities = pgTable("opportunities", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(), pipelineId: uuid("pipeline_id").notNull(), stageId: uuid("stage_id").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "string" }), currency: text("currency").notNull().default("USD"),
  expectedCloseDate: date("expected_close_date", { mode: "string" }),
  ownerUserId: text("owner_user_id").references(() => users.id),
  companyId: uuid("company_id"), contactId: uuid("contact_id"),
  position: doublePrecision("position").notNull().default(0),
  closedReason: text("closed_reason"),
  stageChangedAt: timestamp("stage_changed_at", { withTimezone: true }).notNull().defaultNow(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.pipelineId], foreignColumns: [crmPipelines.tenantId, crmPipelines.id] }),
  foreignKey({ columns: [t.tenantId, t.pipelineId, t.stageId], foreignColumns: [crmPipelineStages.tenantId, crmPipelineStages.pipelineId, crmPipelineStages.id] }),
  foreignKey({ columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  index("opportunities_board_idx").on(t.tenantId, t.pipelineId, t.stageId, t.position),
  index("opportunities_company_idx").on(t.tenantId, t.companyId).where(sql`${t.companyId} is not null`),
  index("opportunities_contact_idx").on(t.tenantId, t.contactId).where(sql`${t.contactId} is not null`),
  check("opportunity_name", sql`length(btrim(${t.name})) between 1 and 200 and ${t.name} = btrim(${t.name})`),
  check("opportunity_amount", sql`${t.amount} is null or (${t.amount} >= 0 and ${t.amount} < 1000000000000)`),
  check("opportunity_currency", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check("opportunity_closed_reason", sql`${t.closedReason} is null or length(${t.closedReason}) between 1 and 500`),
  check("opportunity_version", sql`${t.version} >= 1`)]);
// Deal stage movement, recorded by a trigger on every stage change (no content). Read by owners and admins for the CRM reports.
export const crmDealStageMoves = pgTable("crm_deal_stage_moves", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), dealId: uuid("deal_id").notNull(),
  fromStageId: uuid("from_stage_id").notNull(), toStageId: uuid("to_stage_id").notNull(),
  movedAt: timestamp("moved_at", { withTimezone: true }).notNull().defaultNow(), movedBy: text("moved_by").references(() => users.id, { onDelete: "set null" }),
}, (t) => [foreignKey({ name: "crm_deal_stage_moves_deal_fk", columns: [t.tenantId, t.dealId], foreignColumns: [opportunities.tenantId, opportunities.id] }).onDelete("cascade"),
  index("crm_deal_stage_moves_period_idx").on(t.tenantId, t.movedAt), index("crm_deal_stage_moves_deal_idx").on(t.tenantId, t.dealId, t.movedAt)]);
// CRM-05: tasks (ownership), notes and per-recipient in-app notifications.
// Stored `open` is To do; "open" in filters and counts means not done (open or in_progress).
export const crmTaskStatuses = ["open", "in_progress", "done"] as const;
export const crmTaskPriorities = ["none", "low", "medium", "high"] as const;
export const crmTaskRepeats = ["none", "daily", "weekly", "monthly"] as const;
/** Accent support token keys from the theme registry (no hex), so every palette colours projects. */
export const taskProjectColors = ["accent-support-1", "accent-support-2", "accent-support-3"] as const;
// Tasks T1a: projects group Office tasks. Archived, never deleted; no members list (everyone who reads tasks sees every project).
export const taskProjects = pgTable("task_projects", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id"), department: text("department"),
  name: text("name").notNull(), color: text("color").$type<typeof taskProjectColors[number]>().notNull().default("accent-support-1"),
  position: integer("position").notNull().default(0),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  version: integer("version").notNull().default(1),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  unique("task_project_department").on(t.tenantId, t.campaignId, t.department),
  unique("task_project_campaign_identity").on(t.tenantId, t.campaignId, t.id),
  check("task_project_scope", sql`(${t.campaignId} is null) = (${t.department} is null)`),
  uniqueIndex("task_projects_active_name_idx").on(t.tenantId, sql`lower(${t.name})`).where(sql`${t.archivedAt} is null and ${t.campaignId} is null`),
  index("task_projects_order_idx").on(t.tenantId, t.position),
  check("task_project_name", sql`length(btrim(${t.name})) between 1 and 80 and ${t.name} = btrim(${t.name})`),
  check("task_project_color", sql`${t.color} in ('accent-support-1', 'accent-support-2', 'accent-support-3')`),
  check("task_project_position", sql`${t.position} >= 0`),
  check("task_project_version", sql`${t.version} >= 1`)]);
export const crmTasks = pgTable("crm_tasks", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id"), isMilestone: boolean("is_milestone").notNull().default(false), milestoneId: uuid("milestone_id"),
  completedBy: text("completed_by").references(() => users.id),
  title: text("title").notNull(), body: text("body").notNull().default(""),
  status: text("status").$type<typeof crmTaskStatuses[number]>().notNull().default("open"),
  priority: text("priority").$type<typeof crmTaskPriorities[number]>().notNull().default("none"),
  dueAt: timestamp("due_at", { withTimezone: true }),
  assigneeUserId: text("assignee_user_id").references(() => users.id),
  contactId: uuid("contact_id"), companyId: uuid("company_id"), opportunityId: uuid("opportunity_id"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  projectId: uuid("project_id"),
  boardPosition: integer("board_position").notNull().default(0),
  repeat: text("repeat").$type<typeof crmTaskRepeats[number]>().notNull().default("none"),
  seriesId: uuid("series_id"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
  foreignKey({ columns: [t.tenantId, t.opportunityId], foreignColumns: [opportunities.tenantId, opportunities.id] }),
  foreignKey({ name: "crm_tasks_project_fk", columns: [t.tenantId, t.projectId], foreignColumns: [taskProjects.tenantId, taskProjects.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  foreignKey({ name: "task_campaign_project", columns: [t.tenantId, t.campaignId, t.projectId], foreignColumns: [taskProjects.tenantId, taskProjects.campaignId, taskProjects.id] }),
  unique("task_campaign_identity").on(t.tenantId, t.campaignId, t.id),
  foreignKey({ name: "task_campaign_milestone", columns: [t.tenantId, t.campaignId, t.milestoneId], foreignColumns: [t.tenantId, t.campaignId, t.id] }),
  check("task_milestone_scope", sql`${t.milestoneId} is null or (${t.campaignId} is not null and not ${t.isMilestone})`),
  index("crm_tasks_board_idx").on(t.tenantId, t.projectId, t.status, t.boardPosition),
  uniqueIndex("crm_tasks_series_open_idx").on(t.tenantId, t.seriesId).where(sql`${t.status} <> 'done' and ${t.archivedAt} is null`),
  check("crm_task_board_position", sql`${t.boardPosition} >= 0`),
  check("crm_task_repeat", sql`${t.repeat} in ('none', 'daily', 'weekly', 'monthly') and (${t.repeat} = 'none' or (${t.dueAt} is not null and ${t.seriesId} is not null))`),
  index("crm_tasks_assignee_idx").on(t.tenantId, t.assigneeUserId, t.status, t.dueAt),
  index("crm_tasks_due_idx").on(t.tenantId, t.status, t.dueAt),
  index("crm_tasks_open_assignee_due_idx").on(t.tenantId, t.assigneeUserId, t.dueAt, t.id)
    .where(sql`${t.status} <> 'done' and ${t.archivedAt} is null and ${t.dueAt} is not null`),
  index("crm_tasks_contact_idx").on(t.tenantId, t.contactId).where(sql`${t.contactId} is not null`),
  index("crm_tasks_company_idx").on(t.tenantId, t.companyId).where(sql`${t.companyId} is not null`),
  index("crm_tasks_opportunity_idx").on(t.tenantId, t.opportunityId).where(sql`${t.opportunityId} is not null`),
  check("crm_task_title", sql`length(btrim(${t.title})) between 1 and 200 and ${t.title} = btrim(${t.title})`),
  check("crm_task_body", sql`length(${t.body}) <= 5000`),
  check("crm_task_status", sql`${t.status} in ('open', 'in_progress', 'done')`),
  check("crm_task_priority", sql`${t.priority} in ('none', 'low', 'medium', 'high')`),
  check("crm_task_completed", sql`(${t.status} = 'done') = (${t.completedAt} is not null)`),
  check("crm_task_version", sql`${t.version} >= 1`)]);
// A checklist inside a task, saved with the task (full list under the task's version). At most 50 per task (server).
export const crmTaskSubtasks = pgTable("crm_task_subtasks", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), taskId: uuid("task_id").notNull(),
  title: text("title").notNull(), done: boolean("done").notNull().default(false),
  doneAt: timestamp("done_at", { withTimezone: true }), doneBy: text("done_by").references(() => users.id),
  position: integer("position").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "crm_task_subtasks_task_fk", columns: [t.tenantId, t.taskId], foreignColumns: [crmTasks.tenantId, crmTasks.id] }).onDelete("cascade"),
  index("crm_task_subtasks_task_idx").on(t.tenantId, t.taskId, t.position),
  check("crm_task_subtask_title", sql`length(btrim(${t.title})) between 1 and 200 and ${t.title} = btrim(${t.title})`),
  check("crm_task_subtask_done", sql`${t.done} = (${t.doneAt} is not null) and ${t.done} = (${t.doneBy} is not null)`),
  check("crm_task_subtask_position", sql`${t.position} >= 0`)]);
export const crmNotes = pgTable("crm_notes", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  body: text("body").notNull(),
  contactId: uuid("contact_id"), companyId: uuid("company_id"), opportunityId: uuid("opportunity_id"),
  editedAt: timestamp("edited_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
  foreignKey({ columns: [t.tenantId, t.opportunityId], foreignColumns: [opportunities.tenantId, opportunities.id] }),
  index("crm_notes_contact_idx").on(t.tenantId, t.contactId, t.createdAt).where(sql`${t.contactId} is not null`),
  index("crm_notes_company_idx").on(t.tenantId, t.companyId, t.createdAt).where(sql`${t.companyId} is not null`),
  index("crm_notes_opportunity_idx").on(t.tenantId, t.opportunityId, t.createdAt).where(sql`${t.opportunityId} is not null`),
  // A note belongs to exactly one record.
  check("crm_note_target", sql`num_nonnulls(${t.contactId}, ${t.companyId}, ${t.opportunityId}) = 1`),
  check("crm_note_body", sql`length(btrim(${t.body})) between 1 and 10000`),
  check("crm_note_version", sql`${t.version} >= 1`)]);
export const crmNotificationKinds = ["task_assigned", "task_due", "task_overdue", "ownership_transfer", "volunteer_assigned", "volunteer_changed", "volunteer_cancelled", "volunteer_reminder", "volunteer_swap_requested", "serving_accepted", "serving_declined", "serving_unavailable"] as const;
export const crmNotifications = pgTable("crm_notifications", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  recipientUserId: text("recipient_user_id").notNull().references(() => users.id),
  actorUserId: text("actor_user_id").references(() => users.id),
  kind: text("kind").$type<typeof crmNotificationKinds[number]>().notNull(),
  taskId: uuid("task_id"),
  ownershipOfferId: uuid("ownership_offer_id").references(() => workspaceOwnershipOffers.id),
  volunteerSlotId: uuid("volunteer_slot_id"),
  volunteerRoleId: uuid("volunteer_role_id"),
  // The due time a due/overdue notice was generated for; with the task, recipient and kind it is the dedupe key.
  dueAt: timestamp("due_at", { withTimezone: true }),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.taskId], foreignColumns: [crmTasks.tenantId, crmTasks.id] }),
  foreignKey({ columns: [t.tenantId, t.volunteerSlotId], foreignColumns: [volunteerSlots.tenantId, volunteerSlots.id] }),
  foreignKey({ columns: [t.tenantId, t.volunteerRoleId], foreignColumns: [volunteerRoles.tenantId, volunteerRoles.id] }).onDelete("cascade"),
  index("crm_notifications_recipient_idx").on(t.tenantId, t.recipientUserId, t.readAt, t.createdAt),
  uniqueIndex("crm_notifications_due_unique").on(t.tenantId, t.taskId, t.recipientUserId, t.kind, t.dueAt).where(sql`${t.kind} in ('task_due', 'task_overdue')`),
  check("crm_notification_target", sql`num_nonnulls(${t.taskId}, ${t.ownershipOfferId}, ${t.volunteerSlotId}, ${t.volunteerRoleId}) = 1 and (${t.kind} = 'ownership_transfer') = (${t.ownershipOfferId} is not null) and (${t.kind} in ('volunteer_assigned','volunteer_changed','volunteer_cancelled','volunteer_reminder','volunteer_swap_requested','serving_unavailable')) = (${t.volunteerSlotId} is not null) and (${t.kind} in ('serving_accepted','serving_declined')) = (${t.volunteerRoleId} is not null)`),
  check("crm_notification_kind", sql`${t.kind} in ('task_assigned', 'task_due', 'task_overdue', 'ownership_transfer', 'volunteer_assigned', 'volunteer_changed', 'volunteer_cancelled', 'volunteer_reminder', 'volunteer_swap_requested', 'serving_accepted', 'serving_declined', 'serving_unavailable')`),
  check("crm_notification_due_at", sql`(${t.kind} in ('task_assigned', 'ownership_transfer', 'volunteer_assigned', 'volunteer_changed', 'volunteer_cancelled', 'volunteer_swap_requested', 'serving_accepted', 'serving_declined', 'serving_unavailable')) = (${t.dueAt} is null)`),
  uniqueIndex("crm_notification_volunteer_reminder").on(t.tenantId, t.volunteerSlotId, t.recipientUserId, t.dueAt).where(sql`${t.kind} = 'volunteer_reminder'`),
]);
// Per-person on/off for each due/overdue kind in one ministry (default on; in-app only).
export const crmNotificationPreferences = pgTable("crm_notification_preferences", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  userId: text("user_id").notNull().references(() => users.id),
  due: boolean("due").notNull().default(true),
  overdue: boolean("overdue").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.userId] })]);
export const notificationAreaKeys = ["communities", "office", "social", "taskAssignments", "volunteers", "ministryAdministration"] as const;
/** 0335: a notice kind this person switched off (no row, told). `tenantId` null for their own kinds (events). */
export const notificationMutes = pgTable("notification_mutes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").references(() => workspaces.tenantId, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
}, (t) => [
  unique("notification_mute_once").on(t.userId, t.tenantId, t.kind).nullsNotDistinct(),
  check("notification_mute_kind", sql`${t.kind} in ('task_assigned','giving_reminder','volunteer_reminder','serving_accepted','serving_declined','serving_unavailable','doc_mention','doc_reply','doc_assigned','doc_shared','social_requested','referral_sent','referral_withdrawn','event_changed','live_reminder')`),
  check("notification_mute_not_locked", sql`NOT public.notification_kind_locked(${t.kind})`),
  check("notification_mute_scope", sql`(${t.tenantId} is null) = (${t.kind} in ('event_changed','live_reminder'))`),
]);
export const notificationAreaPreferences = pgTable("notification_area_preferences", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  area: text("area", { enum: notificationAreaKeys }).notNull(),
  enabled: boolean("enabled").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.userId, t.area] }),
  index("notification_area_prefs_account").on(t.userId),
  check("notification_area_known", sql`${t.area} in ('communities','office','social','taskAssignments','volunteers','ministryAdministration')`),
]);

// CRM-06: tenant-scoped CSV imports. One row per CSV data line keeps the preview,
// the error report and batch rollback on the server (ADR 0012).
export const crmImportEntities = ["person", "company"] as const;
export const crmImportStatuses = ["draft", "preview", "running", "completed", "failed", "rolled_back"] as const;
export const crmImportRowStatuses = ["pending", "ready", "done", "error", "skipped", "rolled_back"] as const;
export const crmImportActions = ["create", "update", "skip", "error", "conflict"] as const;
export type CrmImportStats = Partial<Record<"total" | "create" | "update" | "skip" | "error" | "conflict" | "created" | "updated" | "skipped" | "failed" | "removed" | "reverted" | "kept" | "importedBefore", number>>;
/** What "Fill empty fields" changed on a matched record, so a rollback can revert exactly that. */
export type CrmImportApplied = { notes?: boolean; kinds?: boolean; description?: boolean; identifiers?: string[]; companyId?: string; linked?: boolean };
export const crmImports = pgTable("crm_imports", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  entity: text("entity").$type<typeof crmImportEntities[number]>().notNull(),
  status: text("status").$type<typeof crmImportStatuses[number]>().notNull().default("draft"),
  // Client-generated per file selection: re-sending the same upload returns the same import.
  clientKey: uuid("client_key").notNull(),
  fileName: text("file_name").notNull(),
  headers: jsonb("headers").$type<string[]>().notNull(),
  // One target per header, aligned by position; null means "Don't import".
  mapping: jsonb("mapping").$type<(string | null)[]>().notNull(),
  onMatch: text("on_match").$type<"skip" | "fill">().notNull().default("skip"),
  // A fingerprint of the uploaded file, so the same file again is known also after a merge has emptied its rows.
  fileHash: text("file_hash"),
  // Rows an earlier import already added are left out, unless the person asks to add them again.
  addAgain: boolean("add_again").notNull().default(false),
  rowCount: integer("row_count").notNull(),
  stats: jsonb("stats").$type<CrmImportStats>().notNull().default({}),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  previewedAt: timestamp("previewed_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  rolledBackAt: timestamp("rolled_back_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("crm_imports_client_key_idx").on(t.tenantId, t.clientKey),
  index("crm_imports_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
  check("crm_import_entity", sql`${t.entity} in ('person', 'company')`),
  check("crm_import_status", sql`${t.status} in ('draft', 'preview', 'running', 'completed', 'failed', 'rolled_back')`),
  check("crm_import_on_match", sql`${t.onMatch} in ('skip', 'fill')`),
  check("crm_import_rows_bound", sql`${t.rowCount} between 1 and 5000`),
  check("crm_import_file_name", sql`length(btrim(${t.fileName})) between 1 and 200`),
  check("crm_import_shape", sql`jsonb_typeof(${t.headers}) = 'array' and jsonb_typeof(${t.mapping}) = 'array' and jsonb_array_length(${t.headers}) between 1 and 100 and jsonb_array_length(${t.mapping}) = jsonb_array_length(${t.headers})`),
  check("crm_import_version", sql`${t.version} >= 1`)]);
export const crmImportRows = pgTable("crm_import_rows", {
  tenantId: uuid("tenant_id").notNull(), importId: uuid("import_id").notNull(),
  rowNumber: integer("row_number").notNull(),
  // The CSV cells, aligned with the import's headers. Scrubbed to [] when the person is erased.
  raw: jsonb("raw").$type<string[]>().notNull(),
  // "kind:normalized" identifiers parsed from the row, so erasure can find rows about a person.
  matchKeys: text("match_keys").array().notNull().default(sql`'{}'::text[]`),
  status: text("status").$type<typeof crmImportRowStatuses[number]>().notNull().default("pending"),
  action: text("action").$type<typeof crmImportActions[number]>(),
  error: text("error"), warning: text("warning"),
  contactId: uuid("contact_id"), companyId: uuid("company_id"),
  created: boolean("created").notNull().default(false),
  applied: jsonb("applied").$type<CrmImportApplied>(),
  resultVersion: integer("result_version"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.importId, t.rowNumber] }),
  foreignKey({ columns: [t.tenantId, t.importId], foreignColumns: [crmImports.tenantId, crmImports.id] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
  index("crm_import_rows_status_idx").on(t.tenantId, t.importId, t.status, t.rowNumber),
  index("crm_import_rows_contact_idx").on(t.tenantId, t.contactId),
  index("crm_import_rows_company_idx").on(t.tenantId, t.companyId),
  index("crm_import_rows_keys_idx").using("gin", t.matchKeys),
  check("crm_import_row_number", sql`${t.rowNumber} between 1 and 5000`),
  check("crm_import_row_status", sql`${t.status} in ('pending', 'ready', 'done', 'error', 'skipped', 'rolled_back')`),
  check("crm_import_row_action", sql`${t.action} is null or ${t.action} in ('create', 'update', 'skip', 'error', 'conflict')`),
  check("crm_import_row_raw", sql`jsonb_typeof(${t.raw}) = 'array' and octet_length(${t.raw}::text) <= 20000`),
  check("crm_import_row_codes", sql`(${t.error} is null or length(${t.error}) <= 80) and (${t.warning} is null or length(${t.warning}) <= 80)`)]);

export const files = pgTable("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  // Who uploaded it. Empty once that person is no longer in the ministry: the file stays with the ministry.
  ownerId: text("owner_id"),
  key: text("key").notNull(), name: text("name").notNull(), mime: text("mime").notNull(),
  size: bigint("size", { mode: "number" }).notNull(), checksum: text("checksum").notNull(),
  // 0379: a public PDF's pages, read on the server at upload.
  pageCount: integer("page_count"),
  // "sample": a "Look inside" page picture, set by the server only; it is in no picker or file list and no file address serves it.
  status: text("status", { enum: ["pending", "uploaded", "quarantined", "ready", "sample", "deleted"] }).notNull().default("pending"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  erasedAt: timestamp("erased_at", { withTimezone: true }),
  visibility: text("visibility", { enum: ["private", "public"] }).notNull().default("private"),
  socialUpload: boolean("social_upload").notNull().default(false),
  mediaMetadata: jsonb("media_metadata").$type<MediaMetadata>(),
  multipartId: text("multipart_id"),
  socialRetiredAt: timestamp("social_retired_at", { withTimezone: true }),
  socialConfirmUntil: timestamp("social_confirm_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("files_key_idx").on(t.key), unique("files_tenant_id_id_unique").on(t.tenantId, t.id), index("files_tenant_created_idx").on(t.tenantId, t.createdAt),
  // The database empties owner_id only (ON DELETE SET NULL (owner_id), written by hand in the migration: Drizzle cannot name the column).
  foreignKey({ columns: [t.tenantId, t.ownerId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("set null"),
  check("files_page_count", sql`${t.pageCount} between 1 and 100000`),
  check("files_size", sql`${t.size} BETWEEN 1 AND (case when ${t.socialUpload} then ${sql.raw(String(socialUploadLimits.fileBytes))} else 10485760 end)`),
  check("files_checksum", sql`${t.checksum} ~ '^[a-f0-9]{64}$'`),
  check("files_status", sql`${t.status} IN ('pending', 'uploaded', 'quarantined', 'ready', 'sample', 'deleted')`),
  check("files_deleted_state", sql`(${t.status} = 'deleted') = (${t.deletedAt} is not null) and (${t.erasedAt} is null or ${t.status} = 'deleted')`),
  check("files_visibility", sql`${t.visibility} IN ('private', 'public')`),
  check("files_mime", sql`(${t.socialUpload} and ${t.mime} IN (${sql.raw(socialMediaMimes.map(mime => "'" + mime + "'").join(", "))}))
    or (not ${t.socialUpload} and ${t.mime} IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain'))`),
  check("files_social_upload_shape", sql`(not ${t.socialUpload} and ${t.mediaMetadata} is null and ${t.multipartId} is null)
    or (${t.socialUpload} and ${t.visibility} = 'private' and (${t.status} <> 'ready' or (jsonb_typeof(${t.mediaMetadata}) = 'object' and ${t.mediaMetadata} is not null))
       and (${t.multipartId} is null or length(${t.multipartId}) between 1 and 2048))`),
  check("files_social_operation_scope", sql`${t.socialUpload} or (${t.socialRetiredAt} is null and ${t.socialConfirmUntil} is null)`),
  index("social_upload_cleanup_idx").on(t.createdAt, t.id).where(sql`${t.socialUpload} and ${t.status} in ('pending','uploaded')`),
  check("files_key_scope", sql`${t.key} = 'workspaces/' || ${t.tenantId}::text || '/files/' || ${t.id}::text`),
  check("files_name", sql`length(${t.name}) BETWEEN 1 AND 200`),
]);

// CRM-07: contact association events (Zernio, forms and other touchpoints). The event itself is an
// `association.record` row in the audit ledger; this table keeps its content, like crm_notes does for
// notes. A row exists only while the person's consent for its purpose allowed it (ADR 0013).
export const associationSources = ["zernio", "form", "touchpoint"] as const;
export const associationKinds = ["message", "comment", "mention", "form_submission", "signup", "call", "meeting", "visit", "other"] as const;
export const associationPurposes = associationConsentPurposes;
export const crmAssociations = pgTable("crm_associations", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  contactId: uuid("contact_id").notNull(), companyId: uuid("company_id"),
  source: text("source").$type<typeof associationSources[number]>().notNull(),
  kind: text("kind").$type<typeof associationKinds[number]>().notNull(),
  purpose: text("purpose").$type<typeof associationPurposes[number]>().notNull(),
  // The consent event that allowed storing this association (kept for the audit trail).
  consentId: uuid("consent_id").notNull(),
  // Provider event id (for example a Zernio message id) so redelivery is idempotent.
  externalId: text("external_id"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  summary: text("summary").notNull().default(""),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  // Set when erasure of another person scrubbed text that contained their email or phone.
  redactedAt: timestamp("redacted_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
  foreignKey({ columns: [t.tenantId, t.consentId], foreignColumns: [contactConsents.tenantId, contactConsents.id] }),
  uniqueIndex("crm_associations_external_idx").on(t.tenantId, t.source, t.externalId).where(sql`${t.externalId} is not null`),
  index("crm_associations_contact_idx").on(t.tenantId, t.contactId, t.occurredAt),
  index("crm_associations_company_idx").on(t.tenantId, t.companyId, t.occurredAt),
  check("crm_association_source", sql`${t.source} in ('zernio', 'form', 'touchpoint')`),
  check("crm_association_kind", sql`${t.kind} in ('message', 'comment', 'mention', 'form_submission', 'signup', 'call', 'meeting', 'visit', 'other')`),
  check("crm_association_purpose", sql`${t.purpose} in ('messaging', 'form_follow_up', 'newsletter')`),
  check("crm_association_external_id", sql`${t.externalId} is null or length(${t.externalId}) between 1 and 200`),
  check("crm_association_summary", sql`length(${t.summary}) <= 1000`),
  check("crm_association_payload", sql`jsonb_typeof(${t.payload}) = 'object' and octet_length(${t.payload}::text) <= 16384`)]);

// Phase 1 queues use the same composite tenant keys as the CRM spine.
export const jobStatuses = ["queued", "running", "succeeded", "dead_letter"] as const;
export const jobs = pgTable("jobs", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  kind: text("kind").notNull(), idempotencyKey: text("idempotency_key").notNull(),
  fingerprint: text("fingerprint").notNull(), payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  status: text("status", { enum: jobStatuses }).notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0), runAttempts: integer("run_attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5), replayCount: integer("replay_count").notNull().default(0),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp("locked_at", { withTimezone: true }), lockedBy: text("locked_by"), lockToken: uuid("lock_token"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("jobs_tenant_idempotency_idx").on(t.tenantId, t.idempotencyKey),
  index("jobs_tenant_due_idx").on(t.tenantId, t.status, t.scheduledFor),
  index("jobs_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
  check("jobs_status", sql`${t.status} in ('queued', 'running', 'succeeded', 'dead_letter')`),
  check("jobs_attempts", sql`${t.attempts} >= ${t.runAttempts} and ${t.runAttempts} >= 0 and ${t.maxAttempts} between 1 and 20 and ${t.replayCount} >= 0`),
  check("jobs_lock", sql`(${t.status} = 'running' and ${t.lockedAt} is not null and ${t.lockedBy} is not null and ${t.lockToken} is not null) or (${t.status} <> 'running' and ${t.lockedAt} is null and ${t.lockedBy} is null and ${t.lockToken} is null)`),
  check("jobs_key", sql`length(${t.idempotencyKey}) between 1 and 200 and length(${t.kind}) between 1 and 100`),
  check("jobs_fingerprint", sql`${t.fingerprint} ~ '^[a-f0-9]{64}$'`),
  check("jobs_payload", sql`jsonb_typeof(${t.payload}) = 'object' and octet_length(${t.payload}::text) <= 65536`),
  check("jobs_error", sql`${t.lastError} is null or ${t.lastError} in ('HANDLER_FAILED', 'INVALID_JOB_PAYLOAD', 'UNSUPPORTED_JOB_KIND', 'LEASE_EXPIRED')`),
]);
export const outboxEvents = pgTable("outbox_events", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  kind: text("kind").notNull(), idempotencyKey: text("idempotency_key").notNull(), fingerprint: text("fingerprint").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull().defaultNow(),
  dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("outbox_tenant_idempotency_idx").on(t.tenantId, t.idempotencyKey),
  index("outbox_tenant_dispatch_idx").on(t.tenantId, t.dispatchedAt, t.createdAt),
  check("outbox_key", sql`length(${t.idempotencyKey}) between 1 and 190 and length(${t.kind}) between 1 and 100`),
  check("outbox_fingerprint", sql`${t.fingerprint} ~ '^[a-f0-9]{64}$'`),
  check("outbox_payload", sql`jsonb_typeof(${t.payload}) = 'object' and octet_length(${t.payload}::text) <= 65536`),
]);
export const externalWebhookEvents = pgTable("external_webhook_events", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  provider: text("provider").notNull(), connectionId: text("connection_id").notNull(), providerEventId: text("provider_event_id").notNull(),
  resourceId: text("resource_id").notNull(), sequence: integer("sequence").notNull(),
  rawBody: text("raw_body").notNull(), bodyHash: text("body_hash").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("webhooks_tenant_provider_event_idx").on(t.tenantId, t.provider, t.providerEventId),
  index("webhooks_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
  check("webhooks_provider", sql`${t.provider} = 'synthetic'`),
  check("webhooks_sequence", sql`${t.sequence} >= 0`),
  check("webhooks_fields", sql`length(${t.connectionId}) between 1 and 100 and length(${t.providerEventId}) between 1 and 100 and length(${t.resourceId}) between 1 and 100 and octet_length(${t.rawBody}) <= 65536`),
  check("webhooks_body_hash", sql`${t.bodyHash} ~ '^[a-f0-9]{64}$'`),
]);
// A deliberately small synthetic projection proves ordered, idempotent handling.
export const webhookResourceStates = pgTable("webhook_resource_states", {
  tenantId: uuid("tenant_id").notNull(), provider: text("provider").notNull(), connectionId: text("connection_id").notNull(),
  resourceId: text("resource_id").notNull(), sequence: integer("sequence").notNull(),
  eventId: uuid("event_id").notNull(), payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.provider, t.connectionId, t.resourceId] }),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [externalWebhookEvents.tenantId, externalWebhookEvents.id] }),
  check("webhook_state_sequence", sql`${t.sequence} >= 0`),
]);

// CRM-08: outbound CRM webhooks (endpoints and per-event deliveries) and AI tool approvals.
export const crmWebhookEndpointStatuses = ["active", "disabled"] as const;
export const crmWebhookEndpoints = pgTable("crm_webhook_endpoints", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  // HTTPS destination, validated on save and re-validated (with DNS) before every delivery.
  url: text("url").notNull(),
  // CRM event types this endpoint receives (see src/server/crm-events.ts).
  eventTypes: text("event_types").array().notNull(),
  status: text("status").$type<typeof crmWebhookEndpointStatuses[number]>().notNull().default("active"),
  // The signing secret is derived from a server key and this counter; rotating bumps it. No secret is stored.
  secretVersion: integer("secret_version").notNull().default(1),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  check("crm_webhook_endpoint_url", sql`length(${t.url}) between 12 and 2000 and ${t.url} like 'https://%'`),
  check("crm_webhook_endpoint_events", sql`cardinality(${t.eventTypes}) between 1 and 50`),
  check("crm_webhook_endpoint_status", sql`${t.status} in ('active', 'disabled')`),
  check("crm_webhook_endpoint_versions", sql`${t.secretVersion} >= 1 and ${t.version} >= 1`)]);

export const crmWebhookDeliveryStatuses = ["pending", "in_flight", "succeeded", "dead", "cancelled"] as const;
export const crmWebhookDeliveryErrors = ["TIMEOUT", "NETWORK", "BLOCKED_DESTINATION", "INVALID_DESTINATION", "HTTP_STATUS", "REDIRECT", "ENDPOINT_INACTIVE", "EVENT_UNAVAILABLE", "LEASE_EXPIRED"] as const;
export const crmWebhookDeliveries = pgTable("crm_webhook_deliveries", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  endpointId: uuid("endpoint_id").notNull(),
  // The outbox row is the event; its id is the stable event id sent on every attempt.
  eventId: uuid("event_id").notNull(), eventType: text("event_type").notNull(),
  status: text("status").$type<typeof crmWebhookDeliveryStatuses[number]>().notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0), maxAttempts: integer("max_attempts").notNull().default(6),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp("locked_at", { withTimezone: true }), lockToken: uuid("lock_token"),
  // Outcome codes only: never the URL, request body, response body or headers.
  lastStatusCode: integer("last_status_code"), lastError: text("last_error").$type<typeof crmWebhookDeliveryErrors[number]>(),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.endpointId], foreignColumns: [crmWebhookEndpoints.tenantId, crmWebhookEndpoints.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [outboxEvents.tenantId, outboxEvents.id] }),
  uniqueIndex("crm_webhook_deliveries_event_idx").on(t.tenantId, t.endpointId, t.eventId),
  index("crm_webhook_deliveries_due_idx").on(t.tenantId, t.status, t.nextAttemptAt),
  check("crm_webhook_delivery_status", sql`${t.status} in ('pending', 'in_flight', 'succeeded', 'dead', 'cancelled')`),
  check("crm_webhook_delivery_attempts", sql`${t.attempts} >= 0 and ${t.maxAttempts} between 1 and 20 and ${t.attempts} <= ${t.maxAttempts}`),
  check("crm_webhook_delivery_error", sql`${t.lastError} is null or ${t.lastError} in ('TIMEOUT', 'NETWORK', 'BLOCKED_DESTINATION', 'INVALID_DESTINATION', 'HTTP_STATUS', 'REDIRECT', 'ENDPOINT_INACTIVE', 'EVENT_UNAVAILABLE', 'LEASE_EXPIRED')`),
  check("crm_webhook_delivery_status_code", sql`${t.lastStatusCode} is null or ${t.lastStatusCode} between 100 and 599`),
  check("crm_webhook_delivery_type", sql`length(${t.eventType}) between 1 and 100`)]);

export const aiToolApprovalStatuses = ["pending", "approved", "rejected", "consumed"] as const;
export const aiToolApprovals = pgTable("ai_tool_approvals", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  tool: text("tool").notNull(),
  // SHA-256 of the canonical, validated arguments, or for rows the person-only confirmation service records,
  // its keyed binding (HMAC-SHA-256) of the reviewed action. The arguments themselves are not stored.
  argsHash: text("args_hash").notNull(),
  // The person on whose behalf the tool runs; only they can approve it and only they can use the approval.
  requestedBy: text("requested_by").notNull().references(() => users.id),
  status: text("status").$type<typeof aiToolApprovalStatuses[number]>().notNull().default("pending"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }), consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  index("ai_tool_approvals_requester_idx").on(t.tenantId, t.requestedBy, t.createdAt),
  check("ai_tool_approval_tool", sql`${t.tool} ~ '^crm_[a-z_]{1,60}$'`),
  check("ai_tool_approval_hash", sql`${t.argsHash} ~ '^[a-f0-9]{64}$'`),
  check("ai_tool_approval_status", sql`${t.status} in ('pending', 'approved', 'rejected', 'consumed')`),
  check("ai_tool_approval_expiry", sql`${t.expiresAt} > ${t.createdAt} and ${t.expiresAt} <= ${t.createdAt} + interval '10 minutes'`)]);

export const aiConversations = pgTable("ai_conversations", {
  tenantId: uuid("tenant_id").notNull(),
  ownerId: text("owner_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  title: text("title").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: "ai_conversation_pk", columns: [t.tenantId, t.ownerId, t.id] }),
  foreignKey({ name: "ai_conversation_membership_fk", columns: [t.tenantId, t.ownerId],
    foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  index("ai_conversation_history_idx").on(t.tenantId, t.ownerId, t.updatedAt, t.id),
  check("ai_conversation_title", sql`length(trim(${t.title})) between 1 and 120`),
]);

export const aiMessages = pgTable("ai_messages", {
  tenantId: uuid("tenant_id").notNull(),
  ownerId: text("owner_id").notNull(),
  conversationId: uuid("conversation_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  position: integer("position").notNull(),
  role: text("role").$type<"user" | "assistant">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: "ai_message_pk", columns: [t.tenantId, t.ownerId, t.conversationId, t.id] }),
  foreignKey({ name: "ai_message_conversation_fk", columns: [t.tenantId, t.ownerId, t.conversationId],
    foreignColumns: [aiConversations.tenantId, aiConversations.ownerId, aiConversations.id] }).onDelete("cascade"),
  unique("ai_message_position_unique").on(t.tenantId, t.ownerId, t.conversationId, t.position),
  check("ai_message_position", sql`${t.position} > 0`),
  check("ai_message_role", sql`${t.role} in ('user', 'assistant')`),
]);

export const aiMessageParts = pgTable("ai_message_parts", {
  tenantId: uuid("tenant_id").notNull(),
  ownerId: text("owner_id").notNull(),
  conversationId: uuid("conversation_id").notNull(),
  messageId: uuid("message_id").notNull(),
  position: integer("position").notNull(),
  kind: text("kind").$type<"text">().notNull(),
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: "ai_message_part_pk", columns: [t.tenantId, t.ownerId, t.conversationId, t.messageId, t.position] }),
  foreignKey({ name: "ai_message_part_message_fk", columns: [t.tenantId, t.ownerId, t.conversationId, t.messageId],
    foreignColumns: [aiMessages.tenantId, aiMessages.ownerId, aiMessages.conversationId, aiMessages.id] }).onDelete("cascade"),
  check("ai_message_part_position", sql`${t.position} > 0`),
  check("ai_message_part_kind", sql`${t.kind} = 'text'`),
  check("ai_message_part_text", sql`octet_length(${t.text}) between 1 and 8192`),
]);

export const aiRunStatuses = ["queued", "running", "succeeded", "failed", "cancelled"] as const;
export const aiRuns = pgTable("ai_runs", {
  tenantId: uuid("tenant_id").notNull(),
  ownerId: text("owner_id").notNull(),
  conversationId: uuid("conversation_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  messageId: uuid("message_id").notNull(),
  submissionId: uuid("submission_id").notNull(),
  status: text("status").$type<typeof aiRunStatuses[number]>().notNull().default("queued"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // AI-1d. The lease token identifies the one process writing this run; nothing claims a run twice.
  leaseToken: uuid("lease_token"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
  errorCode: text("error_code"),
  replyMessageId: uuid("reply_message_id"),
}, (t) => [
  primaryKey({ name: "ai_run_pk", columns: [t.tenantId, t.ownerId, t.conversationId, t.id] }),
  foreignKey({ name: "ai_run_reply_fk", columns: [t.tenantId, t.ownerId, t.conversationId, t.replyMessageId],
    foreignColumns: [aiMessages.tenantId, aiMessages.ownerId, aiMessages.conversationId, aiMessages.id] }).onDelete("cascade"),
  check("ai_run_error_code", sql`${t.errorCode} is null or ${t.errorCode} ~ '^[a-z_]{1,40}$'`),
  foreignKey({ name: "ai_run_message_fk", columns: [t.tenantId, t.ownerId, t.conversationId, t.messageId],
    foreignColumns: [aiMessages.tenantId, aiMessages.ownerId, aiMessages.conversationId, aiMessages.id] }).onDelete("cascade"),
  unique("ai_run_message_unique").on(t.tenantId, t.ownerId, t.conversationId, t.messageId),
  unique("ai_run_submission_unique").on(t.tenantId, t.ownerId, t.conversationId, t.submissionId),
  check("ai_run_status", sql`${t.status} in ('queued', 'running', 'succeeded', 'failed', 'cancelled')`),
]);

/**
 * AI-1d: the ordered events of one run, persisted as they are produced so a reload or lost connection replays exactly what was
 * streamed. Append-only for the app role; erased with the run.
 */
export const aiRunEvents = pgTable("ai_run_events", {
  tenantId: uuid("tenant_id").notNull(),
  ownerId: text("owner_id").notNull(),
  conversationId: uuid("conversation_id").notNull(),
  runId: uuid("run_id").notNull(),
  sequence: integer("sequence").notNull(),
  type: text("type").$type<"text" | "finish" | "error">().notNull(),
  text: text("text"),
  code: text("code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: "ai_run_event_pk", columns: [t.tenantId, t.ownerId, t.conversationId, t.runId, t.sequence] }),
  foreignKey({ name: "ai_run_event_run_fk", columns: [t.tenantId, t.ownerId, t.conversationId, t.runId],
    foreignColumns: [aiRuns.tenantId, aiRuns.ownerId, aiRuns.conversationId, aiRuns.id] }).onDelete("cascade"),
  check("ai_run_event_shape", sql`${t.sequence} >= 0 and (
    (${t.type} = 'text' and octet_length(${t.text}) between 1 and 8192 and ${t.code} is null)
    or (${t.type} = 'finish' and ${t.text} is null and ${t.code} is null)
    or (${t.type} = 'error' and ${t.text} is null and ${t.code} ~ '^[a-z_]{1,40}$'))`),
]);

/** Content-free submission timestamps for the hourly limit. Rooted in the membership, so deleting a conversation does not reset the count. */
export const aiSubmissionUsage = pgTable("ai_submission_usage", {
  tenantId: uuid("tenant_id").notNull(),
  ownerId: text("owner_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: "ai_submission_usage_pk", columns: [t.tenantId, t.ownerId, t.id] }),
  foreignKey({ name: "ai_submission_usage_membership_fk", columns: [t.tenantId, t.ownerId],
    foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  index("ai_submission_usage_recent_idx").on(t.tenantId, t.ownerId, t.createdAt),
]);

/**
 * AI-1c: one content-free budget reservation per run attempt. Usage totals are sums over these rows (the reserved amount while
 * held, the charged amount once settled), so there is no counter the app could reset. Rooted in the membership, not the run,
 * so deleting a conversation keeps its spend. The trigger sets reserved_at from the database clock and allows only forward moves.
 */
export const aiUsageReservationStatuses = ["held", "settled"] as const;
export const aiUsageReservations = pgTable("ai_usage_reservations", {
  tenantId: uuid("tenant_id").notNull(),
  // Null once the person leaves the ministry: their spend stays in the ministry's month without identifying them.
  ownerId: text("owner_id"),
  id: uuid("id").notNull().defaultRandom(),
  runId: uuid("run_id").notNull(),
  attempt: integer("attempt").notNull(),
  reservedAt: timestamp("reserved_at", { withTimezone: true }).notNull().defaultNow(),
  day: date("day", { mode: "string" }).notNull().generatedAlwaysAs(sql`(timezone('UTC', reserved_at))::date`),
  month: date("month", { mode: "string" }).notNull().generatedAlwaysAs(sql`(date_trunc('month', timezone('UTC', reserved_at)))::date`),
  estimatedInputTokens: bigint("estimated_input_tokens", { mode: "number" }).notNull(),
  estimatedOutputTokens: bigint("estimated_output_tokens", { mode: "number" }).notNull(),
  outputTokenCap: bigint("output_token_cap", { mode: "number" }).notNull(),
  inputMicroUsdPerMillion: bigint("input_micro_usd_per_million", { mode: "number" }).notNull(),
  outputMicroUsdPerMillion: bigint("output_micro_usd_per_million", { mode: "number" }).notNull(),
  toolSteps: integer("tool_steps").notNull(),
  toolStepsUsed: integer("tool_steps_used").notNull().default(0),
  reservedTokens: bigint("reserved_tokens", { mode: "number" }).notNull(),
  reservedMicroUsd: bigint("reserved_micro_usd", { mode: "number" }).notNull(),
  status: text("status").$type<typeof aiUsageReservationStatuses[number]>().notNull().default("held"),
  runStatus: text("run_status").$type<"succeeded" | "failed" | "cancelled">(),
  usage: text("usage").$type<"reported" | "expired_unknown">(),
  actualInputTokens: bigint("actual_input_tokens", { mode: "number" }),
  actualOutputTokens: bigint("actual_output_tokens", { mode: "number" }),
  chargedTokens: bigint("charged_tokens", { mode: "number" }),
  chargedMicroUsd: bigint("charged_micro_usd", { mode: "number" }),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  slotReleasedAt: timestamp("slot_released_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ name: "ai_usage_reservation_pk", columns: [t.tenantId, t.id] }),
  // The migration narrows this to ON DELETE SET NULL (owner_id), which drizzle-kit cannot express.
  foreignKey({ name: "ai_usage_reservation_membership_fk", columns: [t.tenantId, t.ownerId],
    foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("set null"),
  unique("ai_usage_reservation_attempt_unique").on(t.tenantId, t.runId, t.attempt),
  index("ai_usage_reservation_person_day_idx").on(t.tenantId, t.ownerId, t.day),
  index("ai_usage_reservation_ministry_month_idx").on(t.tenantId, t.month),
  index("ai_usage_reservation_active_idx").on(t.tenantId, t.reservedAt).where(sql`slot_released_at is null`),
  check("ai_usage_reservation_counts", sql`${t.attempt} between 1 and 100 and ${t.estimatedInputTokens} >= 0
    and ${t.outputTokenCap} >= 0 and ${t.estimatedOutputTokens} >= ${t.outputTokenCap}
    and ${t.inputMicroUsdPerMillion} >= 0 and ${t.outputMicroUsdPerMillion} >= 0
    and ${t.toolSteps} >= 0 and ${t.toolStepsUsed} between 0 and ${t.toolSteps}`),
  // The reserved totals are exactly the library's rounding: whole tokens, cost rounded up once to the next micro-USD (exact integer division).
  check("ai_usage_reservation_reserved", sql`${t.reservedTokens} = ${t.estimatedInputTokens} + ${t.estimatedOutputTokens}
    and ${t.reservedMicroUsd} = div(${t.estimatedInputTokens}::numeric * ${t.inputMicroUsdPerMillion}
      + ${t.estimatedOutputTokens}::numeric * ${t.outputMicroUsdPerMillion} + 999999, 1000000)`),
  check("ai_usage_reservation_settlement", sql`(${t.status} = 'held' and ${t.runStatus} is null and ${t.usage} is null
      and ${t.actualInputTokens} is null and ${t.actualOutputTokens} is null and ${t.chargedTokens} is null
      and ${t.chargedMicroUsd} is null and ${t.settledAt} is null)
    or (${t.status} = 'settled' and ${t.runStatus} in ('succeeded', 'failed', 'cancelled') and ${t.settledAt} is not null and (
      (${t.usage} = 'reported' and ${t.actualInputTokens} >= 0 and ${t.actualOutputTokens} >= 0
        and ${t.chargedTokens} = ${t.actualInputTokens} + ${t.actualOutputTokens}
        and ${t.chargedMicroUsd} = div(${t.actualInputTokens}::numeric * ${t.inputMicroUsdPerMillion}
          + ${t.actualOutputTokens}::numeric * ${t.outputMicroUsdPerMillion} + 999999, 1000000))
      or (${t.usage} = 'expired_unknown' and ${t.actualInputTokens} is null and ${t.actualOutputTokens} is null
        and ${t.chargedTokens} = ${t.reservedTokens} and ${t.chargedMicroUsd} = ${t.reservedMicroUsd}
        and ${t.settledAt} >= ${t.reservedAt} + interval '24 hours')))`),
]);

// HC-02: canonical Forms storage (owned by Forms, reused by Connect and later registration forms)
// and immutable privacy notice versions. Notice copy is supplied and published by the workspace;
// Harvest stores exactly what was presented and its SHA-256, never generated legal text.
export const privacyNoticeVersions = pgTable("privacy_notice_versions", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  noticeKey: text("notice_key").notNull(), version: integer("version").notNull(), locale: text("locale").notNull(),
  body: text("body").notNull(),
  // Computed by the insert trigger from body; a caller-supplied value is overwritten.
  bodySha256: text("body_sha256").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("privacy_notice_versions_key_idx").on(t.tenantId, t.noticeKey, t.locale, t.version),
  check("privacy_notice_key", sql`${t.noticeKey} ~ '^[a-z0-9][a-z0-9._-]{0,63}$'`),
  check("privacy_notice_version", sql`${t.version} >= 1`),
  check("privacy_notice_locale", sql`${t.locale} ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$' and length(${t.locale}) <= 35`),
  check("privacy_notice_body", sql`length(btrim(${t.body})) between 1 and 20000`),
  check("privacy_notice_hash", sql`${t.bodySha256} ~ '^[a-f0-9]{64}$'`)]);
export const forms = pgTable("forms", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  index("forms_tenant_created_idx").on(t.tenantId, t.createdAt, t.id),
  check("form_name", sql`length(btrim(${t.name})) between 1 and 200 and ${t.name} = btrim(${t.name})`)]);
export const formVersions = pgTable("form_versions", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), formId: uuid("form_id").notNull(),
  version: integer("version").notNull(),
  status: text("status").$type<typeof formVersionStatuses[number]>().notNull().default("draft"),
  definition: jsonb("definition").$type<Record<string, unknown>>().notNull().default({}),
  // Each offered purpose is a separate, unchecked opt-in on the published form.
  offeredPurposes: text("offered_purposes").array().$type<ConnectPurpose[]>().notNull().default(sql`ARRAY[]::text[]`),
  noticeVersionId: uuid("notice_version_id"),
  // Workspace-configured, legally reviewed pending-data retention. No platform default exists:
  // a version cannot publish until it is set. The upper bound only prevents date overflow.
  pendingRetentionDays: integer("pending_retention_days"),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp("published_at", { withTimezone: true }), publishedBy: text("published_by").references(() => users.id),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.formId], foreignColumns: [forms.tenantId, forms.id] }),
  foreignKey({ columns: [t.tenantId, t.noticeVersionId], foreignColumns: [privacyNoticeVersions.tenantId, privacyNoticeVersions.id] }),
  uniqueIndex("form_versions_form_version_idx").on(t.tenantId, t.formId, t.version),
  check("form_version_number", sql`${t.version} >= 1`),
  check("form_version_status", sql`${t.status} in ('draft', 'published', 'retired')`),
  check("form_version_definition", sql`jsonb_typeof(${t.definition}) = 'object' and octet_length(${t.definition}::text) <= 65536`),
  check("form_version_purposes", sql`${t.offeredPurposes} <@ ARRAY['account_communications', 'outreach_follow_up', 'newsletter']::text[] and array_position(${t.offeredPurposes}, null) is null`),
  check("form_version_retention", sql`${t.pendingRetentionDays} between 1 and 36500`), // the platform maximum (30) is enforced by a trigger, migration 0043
  check("form_version_publication", sql`(${t.status} = 'draft' and ${t.publishedAt} is null and ${t.publishedBy} is null and ${t.retiredAt} is null)
    or (${t.status} in ('published', 'retired') and ${t.noticeVersionId} is not null and ${t.pendingRetentionDays} is not null
      and cardinality(${t.offeredPurposes}) >= 1 and ${t.publishedAt} is not null and ${t.publishedBy} is not null
      and (${t.status} = 'retired') = (${t.retiredAt} is not null))`)]);

// HC-02: a campaign's public response source (QR code / short URL). HC-03 adds the lifecycle:
// owner/admin definers publish, disable, rotate and archive; both codes are generated by the database.
export const campaignResponseLinks = pgTable("campaign_response_links", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), campaignId: uuid("campaign_id").notNull(),
  // Null for a resource-only source: it can never accept a response.
  formVersionId: uuid("form_version_id"),
  // Opaque 128-bit code encoded in the QR. Generated by the insert trigger; a caller-supplied value is overwritten.
  publicCode: text("public_code").notNull(),
  // HC-03: human-friendly 60-bit Crockford base32 short code (/s/XXXX-XXXX-XXXX). Also database-generated.
  shortCode: text("short_code").notNull(),
  status: text("status").$type<typeof responseLinkStatuses[number]>().notNull().default("draft"),
  locale: text("locale"),
  // HC-03: internal name for organizers (night, venue, screen). Never exposed publicly.
  label: text("label"),
  // HC-03: the only organizer text the public resolver returns, and only while published.
  publicTitle: text("public_title"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }), publishedBy: text("published_by").references(() => users.id),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  // Incremented on every rotation; retired codes stay in campaign_response_link_codes.
  codeGeneration: integer("code_generation").notNull().default(1),
  rotatedAt: timestamp("rotated_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  foreignKey({ columns: [t.tenantId, t.formVersionId], foreignColumns: [formVersions.tenantId, formVersions.id] }),
  // Public resolution is by code alone, so codes are unique across all workspaces.
  uniqueIndex("campaign_response_links_code_idx").on(t.publicCode),
  uniqueIndex("campaign_response_links_short_code_idx").on(t.shortCode),
  index("campaign_response_links_campaign_idx").on(t.tenantId, t.campaignId, t.createdAt),
  // Target for responses: the link, its campaign and its form version must agree.
  unique("campaign_response_links_parent_key").on(t.tenantId, t.campaignId, t.id, t.formVersionId),
  check("campaign_response_link_code", sql`${t.publicCode} ~ '^[a-f0-9]{32}$'`),
  check("campaign_response_link_short_code", sql`${t.shortCode} ~ '^[0-9A-HJKMNP-TV-Z]{12}$'`),
  check("campaign_response_link_status", sql`${t.status} in ('draft', 'published', 'disabled', 'archived')`),
  check("campaign_response_link_locale", sql`${t.locale} ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$' and length(${t.locale}) <= 35`),
  check("campaign_response_link_label", sql`${t.label} is null or (length(btrim(${t.label})) between 1 and 80 and ${t.label} = btrim(${t.label}))`),
  check("campaign_response_link_title", sql`${t.publicTitle} is null or (length(btrim(${t.publicTitle})) between 1 and 120 and ${t.publicTitle} = btrim(${t.publicTitle}))`),
  check("campaign_response_link_generation", sql`${t.codeGeneration} >= 1`),
  check("campaign_response_link_lifecycle", sql`(${t.status} = 'draft' and ${t.publishedAt} is null and ${t.publishedBy} is null and ${t.archivedAt} is null)
    or (${t.status} in ('published', 'disabled') and ${t.publishedAt} is not null and ${t.archivedAt} is null)
    or (${t.status} = 'archived' and ${t.archivedAt} is not null)`)]);
// HC-03: every code ever issued for a link (current and retired), so a code is never reissued and
// organizers can see when printed material stopped working. Written only by the link definers.
export const campaignResponseLinkCodes = pgTable("campaign_response_link_codes", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), linkId: uuid("link_id").notNull(),
  kind: text("kind").$type<"qr" | "short">().notNull(), code: text("code").notNull(),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.linkId], foreignColumns: [campaignResponseLinks.tenantId, campaignResponseLinks.id] }),
  uniqueIndex("campaign_response_link_codes_code_idx").on(t.code),
  index("campaign_response_link_codes_link_idx").on(t.tenantId, t.linkId, t.issuedAt),
  check("campaign_response_link_code_kind", sql`(${t.kind} = 'qr' and ${t.code} ~ '^[a-f0-9]{32}$') or (${t.kind} = 'short' and ${t.code} ~ '^[0-9A-HJKMNP-TV-Z]{12}$')`),
  check("campaign_response_link_code_retired", sql`${t.retiredAt} is null or ${t.retiredAt} >= ${t.issuedAt}`)]);

// HC-02: restricted pending guest intake. Separate from CRM contacts until HC-06 performs an
// authorized, verified association; nothing here creates a contact, consent or membership.
export const campaignResponses = pgTable("campaign_responses", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(), linkId: uuid("link_id").notNull(), formVersionId: uuid("form_version_id").notNull(),
  // Client-generated retry key; unique per campaign so a retried submission is one response.
  publicSubmissionId: uuid("public_submission_id").notNull(),
  status: text("status").$type<typeof responseStatuses[number]>().notNull().default("pending"),
  preferredName: text("preferred_name"), locale: text("locale"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  // Computed at insert from the form version's retention; never caller-supplied.
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  // Set only by the controlled verified-claim transaction; no direct app write grant.
  contactId: uuid("contact_id"), associatedAt: timestamp("associated_at", { withTimezone: true }),
  erasedAt: timestamp("erased_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  foreignKey({ columns: [t.tenantId, t.formVersionId], foreignColumns: [formVersions.tenantId, formVersions.id] }),
  foreignKey({ name: "campaign_responses_link_fk", columns: [t.tenantId, t.campaignId, t.linkId, t.formVersionId], foreignColumns: [campaignResponseLinks.tenantId, campaignResponseLinks.campaignId, campaignResponseLinks.id, campaignResponseLinks.formVersionId] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  uniqueIndex("campaign_responses_submission_idx").on(t.tenantId, t.campaignId, t.publicSubmissionId),
  index("campaign_responses_campaign_idx").on(t.tenantId, t.campaignId, t.submittedAt),
  index("campaign_responses_expiry_idx").on(t.tenantId, t.expiresAt).where(sql`${t.status} = 'pending'`),
  index("campaign_responses_contact_idx").on(t.tenantId, t.contactId).where(sql`${t.contactId} is not null`),
  check("campaign_response_status", sql`${t.status} in ('pending', 'associated', 'erased')`),
  check("campaign_response_name", sql`${t.preferredName} is null or (length(btrim(${t.preferredName})) between 1 and 100 and ${t.preferredName} = btrim(${t.preferredName}))`),
  check("campaign_response_locale", sql`${t.locale} ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$' and length(${t.locale}) <= 35`),
  check("campaign_response_state", sql`(${t.status} = 'pending' and ${t.expiresAt} is not null and ${t.contactId} is null and ${t.associatedAt} is null and ${t.erasedAt} is null)
    or (${t.status} = 'associated' and ${t.contactId} is not null and ${t.associatedAt} is not null and ${t.erasedAt} is null)
    or (${t.status} = 'erased' and ${t.erasedAt} is not null and ${t.expiresAt} is null and ${t.contactId} is null and ${t.associatedAt} is null
      and ${t.preferredName} is null and ${t.locale} is null)`)]);
// Contact methods awaiting verification. The application role has no grant on this table.
export const campaignResponseContactMethods = pgTable("campaign_response_contact_methods", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), responseId: uuid("response_id").notNull(),
  kind: text("kind").$type<typeof responseContactKinds[number]>().notNull(),
  value: text("value").notNull(), normalizedValue: text("normalized_value").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.responseId], foreignColumns: [campaignResponses.tenantId, campaignResponses.id] }).onUpdate("cascade"),
  uniqueIndex("campaign_response_contact_kind_idx").on(t.tenantId, t.responseId, t.kind),
  check("campaign_response_contact_kind", sql`${t.kind} in ('email', 'phone')`),
  check("campaign_response_contact_value", sql`length(${t.value}) between 1 and 254 and length(${t.normalizedValue}) between 1 and 254`)]);
// Append-only, per-purpose evidence for a pending response: one grant and at most one withdrawal.
export const campaignResponseConsents = pgTable("campaign_response_consents", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), responseId: uuid("response_id").notNull(),
  purpose: text("purpose").$type<ConnectPurpose>().notNull(),
  status: text("status").$type<typeof responseConsentStatuses[number]>().notNull(),
  channel: text("channel").$type<"email" | "sms">(),
  // What was presented: the published form version and its immutable notice version.
  formVersionId: uuid("form_version_id").notNull(), noticeVersionId: uuid("notice_version_id").notNull(),
  actorKind: text("actor_kind").$type<typeof responseConsentActors[number]>().notNull(),
  assistedEvidence: jsonb("assisted_evidence").$type<{ method: "in_person" | "phone"; wordingVersion: string; recordedBy: string }>(),
  recordedBy: text("recorded_by").references(() => users.id),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  redactedAt: timestamp("redacted_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.responseId], foreignColumns: [campaignResponses.tenantId, campaignResponses.id] }).onUpdate("cascade"),
  foreignKey({ columns: [t.tenantId, t.formVersionId], foreignColumns: [formVersions.tenantId, formVersions.id] }),
  foreignKey({ columns: [t.tenantId, t.noticeVersionId], foreignColumns: [privacyNoticeVersions.tenantId, privacyNoticeVersions.id] }),
  uniqueIndex("campaign_response_consents_grant_idx").on(t.tenantId, t.responseId, t.purpose).where(sql`${t.status} = 'granted'`),
  uniqueIndex("campaign_response_consents_withdrawal_idx").on(t.tenantId, t.responseId, t.purpose).where(sql`${t.status} = 'withdrawn'`),
  check("campaign_response_consent_purpose", sql`${t.purpose} in ('account_communications', 'outreach_follow_up', 'newsletter')`),
  check("campaign_response_consent_status", sql`${t.status} in ('granted', 'withdrawn')`),
  check("campaign_response_consent_channel", sql`${t.channel} in ('email', 'sms')`),
  check("campaign_response_consent_actor", sql`(${t.actorKind} = 'subject' and ${t.recordedBy} is null)
    or (${t.actorKind} = 'staff' and (${t.recordedBy} is not null or ${t.redactedAt} is not null))`),
  // Grants come only from the person; staff can record a withdrawal on their behalf, never a grant.
  check("campaign_response_consent_grantor", sql`${t.status} = 'withdrawn' or ${t.actorKind} = 'subject'`),
  check("campaign_response_consent_assisted", sql`${t.assistedEvidence} is null or (${t.status} = 'granted' and ${t.actorKind} = 'subject'
    and ${t.redactedAt} is null and jsonb_typeof(${t.assistedEvidence}) = 'object'
    and coalesce(${t.assistedEvidence}->>'method' in ('in_person','phone'), false)
    and coalesce(${t.assistedEvidence}->>'wordingVersion' ~ '^[a-f0-9]{64}$', false)
    and coalesce(length(${t.assistedEvidence}->>'recordedBy') between 1 and 200, false)
    and ${t.assistedEvidence} - ARRAY['method','wordingVersion','recordedBy'] = '{}'::jsonb)`),
  check("campaign_response_consent_occurrence", sql`${t.occurredAt} <= ${t.recordedAt} + interval '5 minutes'`),
  check("campaign_response_consent_redaction", sql`${t.redactedAt} is null or (${t.channel} is null and ${t.recordedBy} is null)`)]);

// HC-05: one restricted, encrypted pending envelope and revocation-only receipt per response.
// No app table grants; narrow definers derive tenant context from the code or receipt hash.
export const connectIntakeReceipts = pgTable("connect_intake_receipts", {
  tenantId: uuid("tenant_id").notNull(), responseId: uuid("response_id").notNull(),
  receiptHash: text("receipt_hash").notNull(), fingerprint: text("fingerprint").notNull(),
  sealedData: jsonb("sealed_data").$type<Record<string, unknown>>().notNull(),
  replayUntil: timestamp("replay_until", { withTimezone: true }).notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.responseId] }),
  foreignKey({ columns: [t.tenantId, t.responseId], foreignColumns: [campaignResponses.tenantId, campaignResponses.id] }),
  uniqueIndex("connect_intake_receipt_hash_idx").on(t.receiptHash),
  check("connect_intake_receipt_hash", sql`${t.receiptHash} ~ '^[a-f0-9]{64}$' and ${t.fingerprint} ~ '^[a-f0-9]{64}$'`),
  check("connect_intake_sealed", sql`jsonb_typeof(${t.sealedData}) = 'object' and octet_length(${t.sealedData}::text) <= 4096`)]);
export const connectContactDecryptAudit = pgTable("connect_contact_decrypt_audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  purpose: text("purpose").notNull(),
  tenantId: uuid("tenant_id"),
  recordId: uuid("record_id"),
  actorKind: text("actor_kind"),
  actorId: text("actor_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
}, t => [
  check("connect_contact_decrypt_audit_purpose_check", sql`${t.purpose} in ('invitation_request', 'invitation_claim', 'invitation_dispatch', 'legacy_rotation')`),
  index("connect_contact_decrypt_audit_tenant_recent").on(t.tenantId, t.createdAt, t.id),
  check("connect_contact_decrypt_audit_scope", sql`${t.tenantId} IS NOT NULL AND ${t.recordId} IS NOT NULL AND
    CASE ${t.purpose}
      WHEN 'invitation_request' THEN ${t.actorKind} IS NOT DISTINCT FROM 'receipt' AND ${t.actorId} IS NULL
      WHEN 'invitation_claim' THEN ${t.actorKind} IS NOT DISTINCT FROM 'user' AND ${t.actorId} IS NOT NULL
      ELSE ${t.actorKind} IS NOT DISTINCT FROM 'worker' AND ${t.actorId} IS NOT NULL
    END`),
]);
// Opaque, short-lived SOURCE/receipt quotas; no IP address or contact value is stored.
export const connectIntakeLimits = pgTable("connect_intake_limits", {
  key: text("key").primaryKey(), count: integer("count").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [index("connect_intake_limits_expiry_idx").on(t.expiresAt), check("connect_intake_limit_count", sql`${t.count} > 0`)]);

// Restricted, purpose-specific audit for guest/expiry operations. Never impersonates a users row.
// HC retention (migration 0043): one row per sweep. Counts only: no ministry, no response, no person.
export const connectRetentionRuns = pgTable("connect_retention_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status", { enum: ["ok", "failed"] as const }).notNull(),
  responsesErased: integer("responses_erased").notNull().default(0),
  tombstonesDeleted: integer("tombstones_deleted").notNull().default(0),
  errorCode: text("error_code"),
}, (t) => [
  index("connect_retention_runs_finished_idx").on(t.finishedAt.desc()),
  check("connect_retention_run_status", sql`${t.status} in ('ok', 'failed') and (${t.status} = 'failed') = (${t.errorCode} is not null)`),
  check("connect_retention_run_error", sql`${t.errorCode} is null or ${t.errorCode} ~ '^[a-z_]{1,40}$'`),
  check("connect_retention_run_counts", sql`${t.responsesErased} >= 0 and ${t.tombstonesDeleted} >= 0`)]);

export const connectIntakeEvents = pgTable("connect_intake_events", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), responseId: uuid("response_id"),
  event: text("event").notNull(), actor: text("actor").notNull(), purpose: text("purpose"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t=>[primaryKey({columns:[t.tenantId,t.id]}),
  foreignKey({columns:[t.tenantId,t.responseId],foreignColumns:[campaignResponses.tenantId,campaignResponses.id]}),
  check("connect_intake_event_kind",sql`${t.event} in ('submit','withdraw','erase','purge') and ${t.actor} in ('guest','worker')`),
  check("connect_intake_event_purpose",sql`(${t.event}='withdraw' and ${t.purpose} in ('outreach_follow_up','newsletter')) or (${t.event}<>'withdraw' and ${t.purpose} is null)`)]);

// HC-07: private delivery queue and one-use personal-account claim. No direct app grants.
export const connectInvitations = pgTable("connect_invitations", {
 tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), responseId: uuid("response_id").notNull(),
 sourceCode: text("source_code").notNull(), tokenHash: text("token_hash").notNull(), recipientHash: text("recipient_hash").notNull(),
 envelope: jsonb("envelope").$type<Record<string, unknown>>(), expiresAt: timestamp("expires_at",{withTimezone:true}).notNull(),
 issuedAt: timestamp("issued_at",{withTimezone:true}).array().notNull(), generation: integer("generation").notNull().default(1),
 status: text("status").notNull().default("queued"), attempts: integer("attempts").notNull().default(0),
 availableAt: timestamp("available_at",{withTimezone:true}).notNull().defaultNow(), lockedAt: timestamp("locked_at",{withTimezone:true}),
 lease: uuid("lease"), consumedAt: timestamp("consumed_at",{withTimezone:true}),
}, t=>[primaryKey({columns:[t.tenantId,t.id]}),
 foreignKey({columns:[t.tenantId,t.responseId],foreignColumns:[campaignResponses.tenantId,campaignResponses.id]}),
 uniqueIndex("connect_invitation_response_idx").on(t.tenantId,t.responseId),uniqueIndex("connect_invitation_token_idx").on(t.tokenHash),
 index("connect_invitation_due_idx").on(t.status,t.availableAt),
 check("connect_invitation_fields",sql`${t.tokenHash} ~ '^[a-f0-9]{64}$' and ${t.recipientHash} ~ '^[a-f0-9]{64}$' and ${t.sourceCode} ~ '^[a-f0-9]{32}$' and ${t.generation}>0 and ${t.attempts}>=0 and cardinality(${t.issuedAt}) between 1 and 20`),
 check("connect_invitation_status",sql`${t.status} in ('queued','running','sent','failed') and ((${t.status}='running' and ${t.lease} is not null and ${t.lockedAt} is not null) or (${t.status}<>'running' and ${t.lease} is null and ${t.lockedAt} is null))`),
 check("connect_invitation_envelope",sql`${t.envelope} is null or (jsonb_typeof(${t.envelope})='object' and octet_length(${t.envelope}::text)<=4096)`)]);
export const connectInvitationFlows = pgTable("connect_invitation_flows", {
 hash: text("hash").primaryKey(), tenantId: uuid("tenant_id").notNull(), invitationId: uuid("invitation_id").notNull(),
 generation: integer("generation").notNull(), expiresAt: timestamp("expires_at",{withTimezone:true}).notNull(),
},t=>[foreignKey({columns:[t.tenantId,t.invitationId],foreignColumns:[connectInvitations.tenantId,connectInvitations.id]}).onDelete("cascade"),
 check("connect_invitation_flow_hash",sql`${t.hash} ~ '^[a-f0-9]{64}$' and ${t.generation}>0`),index("connect_invitation_flow_expiry_idx").on(t.expiresAt)]);
// HC-06 v3 consumes this grant in the association transaction; legacy HC-07 leaves it unconsumed.
export const responseAccountClaims = pgTable("response_account_claims", {
 tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), responseId: uuid("response_id").notNull(),
 invitationId: uuid("invitation_id").notNull(), userId: text("user_id").notNull().references(()=>users.id,{onDelete:"cascade"}),
 verifiedAt: timestamp("verified_at",{withTimezone:true}).notNull().defaultNow(), expiresAt: timestamp("expires_at",{withTimezone:true}).notNull(),
 associationConsumedAt: timestamp("association_consumed_at",{withTimezone:true}),
},t=>[primaryKey({columns:[t.tenantId,t.id]}),
 foreignKey({columns:[t.tenantId,t.responseId],foreignColumns:[campaignResponses.tenantId,campaignResponses.id]}),
 foreignKey({columns:[t.tenantId,t.invitationId],foreignColumns:[connectInvitations.tenantId,connectInvitations.id]}).onDelete("cascade"),
 uniqueIndex("response_account_claim_response_idx").on(t.tenantId,t.responseId),check("response_account_claim_expiry",sql`${t.expiresAt}>${t.verifiedAt}`)]);

// Personalized QR landing drafts and immutable publication snapshots. Publication writes use
// connect_landing_write only; tenant/link references prevent cross-QR snapshot pointers.
export const connectLandingVersions = pgTable("connect_landing_versions", {
  tenantId: uuid("tenant_id").notNull(), linkId: uuid("link_id").notNull(), revision: integer("revision").notNull(),
  definition: jsonb("definition").$type<LandingDefinition>().notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  publishedBy: text("published_by").notNull().references(() => users.id),
}, (t) => [primaryKey({ columns: [t.tenantId, t.linkId, t.revision] }),
  foreignKey({ name: "connect_landing_versions_link_fk", columns: [t.tenantId, t.linkId], foreignColumns: [campaignResponseLinks.tenantId, campaignResponseLinks.id] }),
  check("connect_landing_versions_revision_check", sql`${t.revision} > 0`),
  check("connect_landing_versions_definition_check", sql`public.valid_connect_landing(${t.definition})`)]);
export const connectLandingStates = pgTable("connect_landing_states", {
  tenantId: uuid("tenant_id").notNull(), linkId: uuid("link_id").notNull(), revision: integer("revision").notNull(),
  definition: jsonb("definition").$type<LandingDefinition>().notNull(), publishedRevision: integer("published_revision"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.linkId] }),
  foreignKey({ name: "connect_landing_states_link_fk", columns: [t.tenantId, t.linkId], foreignColumns: [campaignResponseLinks.tenantId, campaignResponseLinks.id] }),
  foreignKey({ name: "connect_landing_states_published_fk", columns: [t.tenantId, t.linkId, t.publishedRevision], foreignColumns: [connectLandingVersions.tenantId, connectLandingVersions.linkId, connectLandingVersions.revision] }),
  check("connect_landing_states_revision_check", sql`${t.revision} > 0`),
  check("connect_landing_states_definition_check", sql`public.valid_connect_landing(${t.definition})`),
  check("connect_landing_states_check", sql`${t.publishedRevision} is null or ${t.publishedRevision} <= ${t.revision}`)]);

// Hosted CRM publication is separate from Connect publication and its offered purposes.
export const crmFormPublications = pgTable("crm_form_publications", {
  tenantId: uuid("tenant_id").notNull(), formId: uuid("form_id").notNull(), versionId: uuid("version_id").notNull(),
  noticeVersionId: uuid("notice_version_id").notNull(), publishedBy: text("published_by").notNull().references(() => users.id),
  definition: jsonb("definition").notNull(), publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.tenantId, t.formId, t.versionId] }),
  foreignKey({ name: "crm_form_publication_form_fk", columns: [t.tenantId, t.formId], foreignColumns: [forms.tenantId, forms.id] }),
  foreignKey({ name: "crm_form_publication_version_fk", columns: [t.tenantId, t.versionId], foreignColumns: [formVersions.tenantId, formVersions.id] }),
  foreignKey({ name: "crm_form_publication_notice_fk", columns: [t.tenantId, t.noticeVersionId], foreignColumns: [privacyNoticeVersions.tenantId, privacyNoticeVersions.id] }),
  check("crm_form_publication_definition", sql`jsonb_typeof(${t.definition}) = 'object' and ${t.definition}->>'kind' = 'crm-form-v1' and octet_length(${t.definition}::text) <= 65536`)]);

export const crmFormAddresses = pgTable("crm_form_addresses", {
  tenantId: uuid("tenant_id").notNull(), formId: uuid("form_id").notNull(), slug: text("slug").notNull(),
  versionId: uuid("version_id"), retiredAt: timestamp("retired_at", { withTimezone: true }),
}, t => [primaryKey({ columns: [t.tenantId, t.formId] }), uniqueIndex("crm_form_address_slug_idx").on(t.slug),
  foreignKey({ name: "crm_form_address_form_fk", columns: [t.tenantId, t.formId], foreignColumns: [forms.tenantId, forms.id] }),
  foreignKey({ name: "crm_form_address_version_fk", columns: [t.tenantId, t.formId, t.versionId], foreignColumns: [crmFormPublications.tenantId, crmFormPublications.formId, crmFormPublications.versionId] }),
  check("crm_form_address_slug", sql`public.valid_crm_form_slug(${t.slug})`),
  check("crm_form_address_state", sql`(${t.versionId} is null) = (${t.retiredAt} is not null)`)]);

export const crmFormResponses = pgTable("crm_form_responses", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull(), formId: uuid("form_id").notNull(), versionId: uuid("version_id").notNull(),
  contactId: uuid("contact_id").notNull(), companyId: uuid("company_id"), campaignId: uuid("campaign_id"), qrLinkId: uuid("qr_link_id"),
  ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
  labels: text("labels").array().notNull(), answers: jsonb("answers").notNull(), consentBlockId: text("consent_block_id").notNull(),
  requestHash: text("request_hash").notNull(),
  createdContact: boolean("created_contact").notNull(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "crm_form_response_publication_fk", columns: [t.tenantId, t.formId, t.versionId], foreignColumns: [crmFormPublications.tenantId, crmFormPublications.formId, crmFormPublications.versionId] }),
  foreignKey({ name: "crm_form_response_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ name: "crm_form_response_company_fk", columns: [t.tenantId, t.companyId], foreignColumns: [companies.tenantId, companies.id] }),
  foreignKey({ name: "crm_form_response_campaign_fk", columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  foreignKey({ name: "crm_form_response_qr_fk", columns: [t.tenantId, t.qrLinkId], foreignColumns: [campaignResponseLinks.tenantId, campaignResponseLinks.id] }),
  index("crm_form_responses_listing_idx").on(t.tenantId, t.formId, t.submittedAt, t.id),
  index("crm_form_responses_contact_idx").on(t.tenantId, t.contactId),
  index("crm_form_responses_expiry_idx").on(t.tenantId, t.expiresAt),
  check("crm_form_response_answers", sql`jsonb_typeof(${t.answers}) = 'object' and octet_length(${t.answers}::text) <= 65536 and (${t.answers}->>${t.consentBlockId} = 'yes') is true`),
  check("crm_form_response_request_hash", sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),
  check("crm_form_response_expiry", sql`${t.expiresAt} > ${t.submittedAt}`)]);

// Short-lived anonymous abuse counters and replay keys never contain answers or contact identifiers.
export const crmFormQuotas = pgTable("crm_form_quotas", {
  scope: text("scope").notNull(), minute: timestamp("minute", { withTimezone: true }).notNull(), attempts: integer("attempts").notNull(),
}, t => [primaryKey({ columns: [t.scope, t.minute] }), index("crm_form_quota_expiry_idx").on(t.minute)]);
export const crmFormReceipts = pgTable("crm_form_receipts", {
  id: uuid("id").primaryKey(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [index("crm_form_receipt_expiry_idx").on(t.expiresAt)]);

// A minimal source tag that outlives the hosted-form response: the immutable publication title and the first
// submission time, never answers. Written only by the submit definer; removed on erasure, moved on merge.
export const contactFormSources = pgTable("contact_form_sources", {
  tenantId: uuid("tenant_id").notNull(), contactId: uuid("contact_id").notNull(), formId: uuid("form_id").notNull(), versionId: uuid("version_id").notNull(),
  formTitle: text("form_title").notNull(), occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.contactId, t.versionId] }),
  foreignKey({ name: "contact_form_sources_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  foreignKey({ name: "contact_form_sources_publication_fk", columns: [t.tenantId, t.formId, t.versionId], foreignColumns: [crmFormPublications.tenantId, crmFormPublications.formId, crmFormPublications.versionId] }),
  check("contact_form_sources_title", sql`length(${t.formTitle}) <= 300`)]);

// The durable first source of a person: only the source kind and the first-seen date, never content. It outlives the evidence
// (a Connect response, an import row) that expires or is purged, and goes when the person is erased. Written by definer triggers;
// a merge keeps the earliest.
export const contactFirstSources = pgTable("contact_first_sources", {
  tenantId: uuid("tenant_id").notNull(), contactId: uuid("contact_id").notNull(),
  kind: text("kind").$type<"manual" | "csv_import" | "connect" | "form" | "ad_lead" | "booking">().notNull(),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.contactId] }),
  foreignKey({ name: "contact_first_sources_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  check("contact_first_sources_kind", sql`${t.kind} in ('manual', 'csv_import', 'connect', 'form', 'ad_lead', 'booking')`)]);

// HC-06A: minimal provenance; trusted database writers own all mutations.
export const contactSourceEvents = pgTable("contact_source_events", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), contactId: uuid("contact_id").notNull(),
  kind: text("kind").$type<"manual" | "csv_import" | "connect" | "form" | "ad_lead" | "booking">().notNull(),
  outcome: text("outcome").$type<"created" | "updated">().notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  importId: uuid("import_id"), rowNumber: integer("row_number"),
  responseId: uuid("response_id"), entryRoute: text("entry_route").$type<"qr" | "short">(),
  crmFormResponseId: uuid("crm_form_response_id"),
  // 0105: what an ad-lead source says about itself (network, the Harvest ad lead form, the campaign reference the network reported). Never answers or consent text.
  adNetwork: text("ad_network"), adFormId: uuid("ad_form_id"), adCampaignRef: text("ad_campaign_ref"),
  revertedAt: timestamp("reverted_at", { withTimezone: true }),
}, t => [foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.importId], foreignColumns: [crmImports.tenantId, crmImports.id] }),
  foreignKey({ name: "contact_sources_response_fk", columns: [t.tenantId, t.responseId], foreignColumns: [campaignResponses.tenantId, campaignResponses.id] }).onUpdate("cascade"),
  foreignKey({ name: "contact_sources_crm_form_response_fk", columns: [t.tenantId, t.crmFormResponseId], foreignColumns: [crmFormResponses.tenantId, crmFormResponses.id] }).onDelete("cascade"),
  uniqueIndex("contact_sources_crm_form_response_unique").on(t.tenantId, t.crmFormResponseId).where(sql`${t.crmFormResponseId} is not null`),
  uniqueIndex("contact_sources_response_unique").on(t.tenantId, t.responseId).where(sql`${t.kind} = 'connect'`),
  uniqueIndex("contact_sources_import_unique").on(t.tenantId, t.importId, t.rowNumber).where(sql`${t.kind} = 'csv_import'`),
  index("contact_sources_history").on(t.tenantId, t.contactId, t.occurredAt, t.id),
  check("contact_sources_contract", sql`(${t.kind} <> 'ad_lead' and (((${t.kind} = 'manual' and ${t.outcome} = 'created' and ${t.importId} is null and ${t.rowNumber} is null and ${t.revertedAt} is null and ${t.responseId} is null and ${t.entryRoute} is null) or (${t.kind} = 'csv_import' and ${t.outcome} in ('created','updated') and ${t.importId} is not null and ${t.rowNumber} is not null and ${t.rowNumber} > 0 and ${t.responseId} is null and ${t.entryRoute} is null) or (${t.kind} = 'connect' and ${t.outcome} in ('created','updated') and ${t.importId} is null and ${t.rowNumber} is null and ${t.revertedAt} is null and ${t.responseId} is not null and ${t.entryRoute} is not null and ${t.entryRoute} in ('qr','short'))) and ${t.crmFormResponseId} is null or (${t.kind} = 'form' and ${t.outcome} in ('created','updated') and ${t.importId} is null and ${t.rowNumber} is null and ${t.revertedAt} is null and ${t.responseId} is null and ${t.entryRoute} is null and ${t.crmFormResponseId} is not null))) or (${t.kind} = 'ad_lead' and ${t.outcome} in ('created','updated') and ${t.importId} is null and ${t.rowNumber} is null and ${t.revertedAt} is null and ${t.responseId} is null and ${t.entryRoute} is null and ${t.crmFormResponseId} is null) or (${t.kind} = 'booking' and ${t.outcome} in ('created','updated') and ${t.importId} is null and ${t.rowNumber} is null and ${t.revertedAt} is null and ${t.responseId} is null and ${t.entryRoute} is null and ${t.crmFormResponseId} is null)`),
  check("contact_sources_ad_detail", sql`(${t.kind} = 'ad_lead') = (${t.adNetwork} is not null) and (${t.kind} = 'ad_lead' or (${t.adFormId} is null and ${t.adCampaignRef} is null)) and (${t.adCampaignRef} is null or length(${t.adCampaignRef}) <= 200)`)]);

// HC-06B restricted persistence; app access goes through scoped capability services.
export const connectResponseSubjects = pgTable("connect_response_subjects", {
  tenantId: uuid("tenant_id").notNull(), responseId: uuid("response_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  handle: uuid("handle").notNull().defaultRandom().unique(), boundAt: timestamp("bound_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.tenantId, t.responseId] }),
  foreignKey({ columns: [t.tenantId, t.responseId], foreignColumns: [campaignResponses.tenantId, campaignResponses.id] }).onUpdate("cascade"),
  index("connect_subject_user").on(t.userId, t.handle)]);
export const connectConsentOrigins = pgTable("connect_consent_origins", {
  tenantId: uuid("tenant_id").notNull(), consentId: uuid("consent_id").notNull(), responseId: uuid("response_id").notNull(),
  responseConsentId: uuid("response_consent_id").notNull(), formVersionId: uuid("form_version_id").notNull(), noticeVersionId: uuid("notice_version_id").notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.consentId] }),
  uniqueIndex("connect_consent_origins_response_unique").on(t.tenantId, t.responseConsentId),
  foreignKey({ columns: [t.tenantId, t.consentId], foreignColumns: [contactConsents.tenantId, contactConsents.id] }),
  foreignKey({ columns: [t.tenantId, t.responseId], foreignColumns: [campaignResponses.tenantId, campaignResponses.id] }).onUpdate("cascade"),
  foreignKey({ columns: [t.tenantId, t.responseConsentId], foreignColumns: [campaignResponseConsents.tenantId, campaignResponseConsents.id] }),
  foreignKey({ columns: [t.tenantId, t.formVersionId], foreignColumns: [formVersions.tenantId, formVersions.id] }),
  foreignKey({ columns: [t.tenantId, t.noticeVersionId], foreignColumns: [privacyNoticeVersions.tenantId, privacyNoticeVersions.id] })]);
export const connectClaimCompletions = pgTable("connect_claim_completions", {
  flowHash: text("flow_hash").primaryKey(), tenantId: uuid("tenant_id").notNull(), responseId: uuid("response_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [foreignKey({ columns: [t.tenantId, t.responseId], foreignColumns: [campaignResponses.tenantId, campaignResponses.id] }).onUpdate("cascade"),
  index("connect_completion_expiry").on(t.expiresAt), check("connect_completion_hash", sql`${t.flowHash} ~ '^[a-f0-9]{64}$'`)]);

// HC-13: one follow-up case per verified, associated response (the HC-06 request key). It holds ids, state and timestamps only: no name,
// contact method or free text. Writes happen only through the followup_* definers; the application role has no write grant and reads
// the minimal columns through RLS (owner/admin: all; the assigned member: own open cases). campaign_id and response_id are not readable
// by the application role. Migration 0048 (hand-written part) adds RLS, grants, the guard and the lifecycle hooks.
export const followUpCases = pgTable("followup_cases", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(), responseId: uuid("response_id").notNull(), contactId: uuid("contact_id").notNull(),
  state: text("state").$type<FollowUpCaseState>().notNull().default("requested"),
  assigneeId: text("assignee_id"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  stateChangedAt: timestamp("state_changed_at", { withTimezone: true }).notNull().defaultNow(),
  assignedAt: timestamp("assigned_at", { withTimezone: true }),
  // 0352 (U07-07): what is to be done next and by which day. No free text; written only through followup_plan_case.
  dueOn: date("due_on"),
  nextAction: text("next_action").$type<"call" | "message" | "meet">(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  check("followup_case_next_action", sql`${t.nextAction} in ('call', 'message', 'meet')`),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  foreignKey({ columns: [t.tenantId, t.responseId], foreignColumns: [campaignResponses.tenantId, campaignResponses.id] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ columns: [t.tenantId, t.assigneeId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }),
  uniqueIndex("followup_cases_response_idx").on(t.tenantId, t.responseId),
  index("followup_cases_queue_idx").on(t.tenantId, t.createdAt, t.id),
  index("followup_cases_assignee_idx").on(t.tenantId, t.assigneeId, t.createdAt, t.id).where(sql`${t.assigneeId} is not null`),
  index("retention_followup_closed").on(t.stateChangedAt, t.tenantId, t.id).where(sql`${t.state} = 'closed'`),
  index("followup_cases_contact_idx").on(t.tenantId, t.contactId),
  index("followup_cases_campaign_idx").on(t.tenantId, t.campaignId, t.createdAt, t.id),
  check("followup_case_state", sql`${t.state} in ('requested', 'awaiting_assignment', 'assigned', 'attempted', 'no_response', 'connected', 'closed', 'withdrawn')`),
  check("followup_case_assignee", sql`(${t.state} in ('assigned', 'attempted') and ${t.assigneeId} is not null)
    or (${t.state} in ('requested', 'awaiting_assignment', 'withdrawn') and ${t.assigneeId} is null) or ${t.state} in ('no_response', 'connected', 'closed')`),
  check("followup_case_assigned_at", sql`(${t.assigneeId} is null) or (${t.assignedAt} is not null)`),
  check("followup_case_version", sql`${t.version} >= 1`)]);

// 0352 (U07-01/02): from a follow-up, a ministry asks a person whether they would like one of its communities, courses or reading plans. The person
// answers in the app; nothing is joined or started by the question, and each thing is asked once, so a No is final. The names are copied in because
// the person may not belong to the ministry. Written and read only through the followup_offer_* definers; the application role has no grant.
export const followUpOfferKinds = ["community", "course", "plan"] as const;
export const followUpOffers = pgTable("followup_offers", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), caseId: uuid("case_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").$type<typeof followUpOfferKinds[number]>().notNull(), targetId: uuid("target_id").notNull(),
  title: text("title").notNull(), path: text("path").notNull(), ministry: text("ministry").notNull(),
  status: text("status").$type<"waiting" | "yes" | "no" | "withdrawn">().notNull().default("waiting"),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "followup_offers_case_fk", columns: [t.tenantId, t.caseId], foreignColumns: [followUpCases.tenantId, followUpCases.id] }).onDelete("cascade"),
  uniqueIndex("followup_offers_once").on(t.tenantId, t.userId, t.kind, t.targetId),
  index("followup_offers_case_idx").on(t.tenantId, t.caseId),
  index("followup_offers_person_idx").on(t.userId, t.status),
  check("followup_offer_kind", sql`${t.kind} in ('community', 'course', 'plan')`),
  check("followup_offer_status", sql`${t.status} in ('waiting', 'yes', 'no', 'withdrawn')`),
  check("followup_offer_text", sql`length(${t.title}) between 1 and 200 and length(${t.ministry}) between 1 and 200`),
  check("followup_offer_path", sql`${t.path} ~ '^/(communities|courses|bible/plans)/[a-z0-9/-]+$'`)]);

// Communities (ADR 0013, C02/C03). Visibility, admission and pricing are independent settings.
// Member access is enforced by RLS through an active community_memberships row; staff access by tenant.
export const communityStatuses = ["draft", "published", "archived"] as const;
export const communityVisibilities = ["listed", "unlisted", "hidden"] as const;
export const communityPricings = ["free", "paid"] as const;
export const communityMembershipRoles = ["owner", "admin", "moderator", "contributor", "member"] as const;
export const communityMembershipStatuses = ["active", "pending", "banned", "left", "removed"] as const;
export const entitlementSources = ["community_free_join", "admin_grant", "invitation", "application", "product_purchase", "bundle", "subscription", "free_enrolment"] as const;
export const reservedCommunitySlugs = ["new", "discover", "search", "create", "settings", "admin", "api", "me", "account", "unsubscribe"] as const;
const reservedSlugSql = sql.raw(reservedCommunitySlugs.map((slug) => `'${slug}'`).join(", "));

export const communities = pgTable("communities", {
  eventPublicationEpoch: uuid("event_publication_epoch").notNull().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  tagline: text("tagline"),
  status: text("status", { enum: communityStatuses }).notNull().default("draft"),
  /** Set while the owner has archived it: members read, nobody writes or joins; it is hidden from outside and this keeps the visibility to bring back (0344). */
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  archivedVisibility: text("archived_visibility", { enum: communityVisibilities }),
  visibility: text("visibility", { enum: communityVisibilities }).notNull().default("hidden"),
  pricing: text("pricing", { enum: communityPricings }).notNull().default("free"),
  allowOpen: boolean("allow_open").notNull().default(false),
  allowApply: boolean("allow_apply").notNull().default(false),
  allowInvite: boolean("allow_invite").notNull().default(true),
  memberInvitesEnabled: boolean("member_invites_enabled").notNull().default(false),
  allowEntitlement: boolean("allow_entitlement").notNull().default(false),
  description: text("description"),
  // Individual rules (PR 4a replaced the single free-text field).
  rulesList: text("rules_list").array().notNull().default(sql`ARRAY[]::text[]`),
  // Bumped whenever the rules change; joiners must accept the current version (PR 3).
  rulesVersion: integer("rules_version").notNull().default(0),
  // Shared question set (src/lib/questions.ts), bumped by questionsVersion on every change.
  joinQuestions: jsonb("join_questions").$type<import("../lib/questions").Question[]>().notNull().default(sql`'[]'::jsonb`),
  questionsVersion: integer("questions_version").notNull().default(0),
  // C12a: held content. New members' first post waits for a host; matching banned words hold posts and replies.
  holdFirstPosts: boolean("hold_first_posts").notNull().default(false),
  bannedWords: text("banned_words").array().notNull().default(sql`ARRAY[]::text[]`),
  // C15a: shown in the new-member welcome card; the introductions category is where "Introduce yourself" leads.
  welcomeMessage: text("welcome_message"),
  introCategoryId: uuid("intro_category_id").references((): AnyPgColumn => communityCategories.id, { onDelete: "set null" }),
  forumPosting: text("forum_posting", { enum: ["everyone", "hosts"] }).notNull().default("everyone"),
  chatEnabled: boolean("chat_enabled").notNull().default(true),
  dmPolicy: text("dm_policy").notNull().default("channels_only"),
  discoverOptIn: boolean("discover_opt_in").notNull().default(false),
  // 0188: the optional square picture (Home tiles, community lists); initials stand in when it is null. A ready file of this community only.
  pictureFileId: uuid("picture_file_id").references((): AnyPgColumn => communityPictureFiles.id, { onDelete: "set null" }),
  // 0253: the optional landscape cover of the member hero (phones); a ready file of this community in the same upload table as the picture.
  coverFileId: uuid("cover_file_id").references((): AnyPgColumn => communityPictureFiles.id, { onDelete: "set null" }),
  // Set the first time the community is published and never cleared (0128): once set, the address (slug) is locked for good.
  firstPublishedAt: timestamp("first_published_at", { withTimezone: true }),
  // Cleared if the creator's account is deleted, so account erasure is never blocked by a community.
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  version: integer("version").notNull().default(1),
  // 0268: active members, kept by a trigger on community_memberships (status = 'active' only). Never written by the application.
  memberCount: integer("member_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("communities_slug_idx").on(t.slug),
  check("community_member_count", sql`${t.memberCount} >= 0`),
  check("community_forum_posting", sql`${t.forumPosting} in ('everyone', 'hosts')`),
  check("community_dm_policy", sql`${t.dmPolicy} in ('channels_only','members')`),
  check("community_slug", sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$' and ${t.slug} not in (${reservedSlugSql})`),
  check("community_name", sql`length(${t.name}) between 1 and 80`),
  check("community_tagline", sql`${t.tagline} is null or length(${t.tagline}) between 1 and 160`),
  check("community_status", sql`${t.status} in ('draft', 'published', 'archived')`),
  check("community_visibility", sql`${t.visibility} in ('listed', 'unlisted', 'hidden')`),
  check("community_pricing", sql`${t.pricing} in ('free', 'paid')`),
  check("community_version", sql`${t.version} >= 1`),
  check("community_description", sql`${t.description} is null or length(${t.description}) between 1 and 2000`),
  check("community_rules_list", sql`cardinality(${t.rulesList}) <= 20`),
  check("community_join_questions", sql`jsonb_typeof(${t.joinQuestions}) = 'array' and jsonb_array_length(${t.joinQuestions}) <= 10`),
  check("community_questions_version", sql`${t.questionsVersion} >= 0`),
  check("community_banned_words", sql`cardinality(${t.bannedWords}) <= 100`),
  check("community_welcome_message", sql`${t.welcomeMessage} is null or length(${t.welcomeMessage}) between 1 and 1000`),
  check("community_rules_version", sql`${t.rulesVersion} >= 0`)]);

// C20: joins that started from a QR page's recommended community. A count per QR link and community and nothing else: no person, membership,
// response or time is stored. Written only by public.connect_count_community_join in the transaction that created the membership.
export const connectCommunityJoinCounts = pgTable("connect_community_join_counts", {
  tenantId: uuid("tenant_id").notNull(), linkId: uuid("link_id").notNull(), communityId: uuid("community_id").notNull(),
  joins: integer("joins").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.tenantId, t.linkId, t.communityId] }),
  foreignKey({ name: "connect_community_join_counts_link_fk", columns: [t.tenantId, t.linkId], foreignColumns: [campaignResponseLinks.tenantId, campaignResponseLinks.id] }).onDelete("cascade"),
  foreignKey({ name: "connect_community_join_counts_community_fk", columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("connect_community_join_counts_joins", sql`${t.joins} >= 0`)]);

export const communityMemberships = pgTable("community_memberships", {
  eventAccessEpoch: uuid("event_access_epoch").notNull().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: communityMembershipRoles }).notNull().default("member"),
  status: text("status", { enum: communityMembershipStatuses }).notNull().default("pending"),
  joinedAt: timestamp("joined_at", { withTimezone: true }),
  rulesVersionAccepted: integer("rules_version_accepted"),
  adultConfirmedAt: timestamp("adult_confirmed_at", { withTimezone: true }),
  joinAnswers: jsonb("join_answers").$type<import("../lib/questions").Answers>(),
  mutedUntil: timestamp("muted_until", { withTimezone: true }),
  dmAcceptMembers: boolean("dm_accept_members").notNull().default(true),
  canManageSupport: boolean("can_manage_support").notNull().default(false),
  chatStateRev: bigint("chat_state_rev", { mode: "number" }).notNull().default(0),
  // C15a: notification preferences, the last time the bell was opened and the dismissed welcome card.
  notifyReplies: boolean("notify_replies").notNull().default(true),
  notifyLikes: boolean("notify_likes").notNull().default(true),
  notifyAnnouncements: boolean("notify_announcements").notNull().default(true),
  notificationsMuted: boolean("notifications_muted").notNull().default(false),
  notificationsSeenAt: timestamp("notifications_seen_at", { withTimezone: true }),
  welcomeDismissedAt: timestamp("welcome_dismissed_at", { withTimezone: true }),
  // C15b: how much community email this person gets. Digest frequencies start counting from the cursor.
  emailFrequency: text("email_frequency", { enum: ["off", "important", "daily", "weekly"] as const }).notNull().default("important"),
  emailDigestCursor: timestamp("email_digest_cursor", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.communityId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }),
  check("community_chat_state_rev", sql`${t.chatStateRev} >= 0`),
  index("community_memberships_user_idx").on(t.userId, t.status),
  check("community_membership_role", sql`${t.role} in ('owner', 'admin', 'moderator', 'contributor', 'member')`),
  check("community_membership_status", sql`${t.status} in ('active', 'pending', 'banned', 'left', 'removed')`),
  check("community_membership_email_frequency", sql`${t.emailFrequency} in ('off', 'important', 'daily', 'weekly')`)]);

export const communityMemberInviteLinks = pgTable("community_member_invite_links", {
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull(),
  generation: uuid("generation").notNull(),
  tokenHash: text("token_hash").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.userId] }),
  foreignKey({ name: "community_member_invite_membership_fk", columns: [t.tenantId, t.communityId, t.userId],
    foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
  uniqueIndex("community_member_invite_hash_idx").on(t.tokenHash),
  check("community_member_invite_token_hash", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
]);

export const entitlements = pgTable("entitlements", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  catalogItemId: uuid("catalog_item_id"),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  resourceType: text("resource_type").notNull(),
  resourceId: uuid("resource_id").notNull(),
  tier: text("tier"),
  source: text("source", { enum: entitlementSources }).notNull(),
  grantedBy: text("granted_by").references(() => users.id, { onDelete: "set null" }),
  validFrom: timestamp("valid_from", { withTimezone: true }).notNull().defaultNow(),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedBy: text("revoked_by").references(() => users.id, { onDelete: "set null" }),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  index("entitlements_subject_idx").on(t.userId, t.resourceType, t.resourceId),
  foreignKey({ columns: [t.tenantId, t.catalogItemId, t.userId], foreignColumns: [catalogEnrolments.tenantId, catalogEnrolments.itemId, catalogEnrolments.userId] }),
  uniqueIndex("entitlement_free_enrolment_idx").on(t.tenantId, t.catalogItemId, t.userId).where(sql`${t.source} = 'free_enrolment' and ${t.revokedAt} is null`),
  check("entitlement_resource_type", sql`${t.resourceType} in ('community','course','product')`),
  check("entitlement_catalog_link", sql`(${t.resourceType} = 'community' and ${t.catalogItemId} is null and ${t.source} <> 'free_enrolment') or
    (${t.resourceType} in ('course','product') and ${t.catalogItemId} is not null and ${t.catalogItemId} = ${t.resourceId} and ${t.source} = 'free_enrolment')`),
  check("entitlement_source", sql`${t.source} in ('community_free_join', 'admin_grant', 'invitation', 'application', 'product_purchase', 'bundle', 'subscription', 'free_enrolment')`),
  check("entitlement_window", sql`${t.validUntil} is null or ${t.validUntil} > ${t.validFrom}`),
  check("entitlement_tier", sql`${t.tier} is null or length(${t.tier}) between 1 and 80`),
  check("entitlement_reason", sql`${t.reason} is null or length(${t.reason}) between 1 and 200`),
  // revoked_by may become null if that account is deleted, but never names a revoker without a revocation time.
  check("entitlement_revocation", sql`${t.revokedBy} is null or ${t.revokedAt} is not null`)]);

// PR 3 (C08): personal invitation links. Only hashes of the email and the token are stored.
export const communityInvites = pgTable("community_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  emailHash: text("email_hash").notNull(),
  emailHint: text("email_hint").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  redeemedBy: text("redeemed_by").references(() => users.id, { onDelete: "set null" }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  /** The invited person said no; the invitation is also revoked. */
  declinedAt: timestamp("declined_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  uniqueIndex("community_invites_open_idx").on(t.communityId, t.emailHash).where(sql`${t.redeemedAt} is null and ${t.revokedAt} is null`),
  index("community_invites_email_idx").on(t.emailHash),
  check("community_invite_hashes", sql`${t.emailHash} ~ '^[a-f0-9]{64}$' and ${t.tokenHash} ~ '^[a-f0-9]{64}$'`),
  check("community_invite_hint", sql`length(${t.emailHint}) between 3 and 320`)]);

// PR 4a (C07): applications to join. Staff-only table; applicants act through definers (migration 0037).
export const communityApplicationStatuses = ["pending", "info_requested", "approved", "declined", "withdrawn"] as const;
export const communityApplications = pgTable("community_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status", { enum: communityApplicationStatuses }).notNull().default("pending"),
  answers: jsonb("answers").$type<import("../lib/questions").Answers>().notNull().default(sql`'{}'::jsonb`),
  questionsVersion: integer("questions_version").notNull(),
  rulesVersion: integer("rules_version").notNull(),
  adultConfirmedAt: timestamp("adult_confirmed_at", { withTimezone: true }).notNull(),
  infoRequest: text("info_request"),
  reviewerNote: text("reviewer_note"),
  decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  /** The applicant removed a declined application from their own list; the community's record stays until it is purged. */
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  uniqueIndex("community_applications_open_idx").on(t.communityId, t.userId).where(sql`${t.status} in ('pending', 'info_requested')`),
  index("community_applications_queue_idx").on(t.tenantId, t.communityId, t.status, t.createdAt),
  check("community_application_status", sql`${t.status} in ('pending', 'info_requested', 'approved', 'declined', 'withdrawn')`),
  check("community_application_answers", sql`jsonb_typeof(${t.answers}) = 'object'`),
  check("community_application_info", sql`${t.infoRequest} is null or length(${t.infoRequest}) between 1 and 500`),
  check("community_application_note", sql`${t.reviewerNote} is null or length(${t.reviewerNote}) between 1 and 1000`)]);

// M20: who invited whom with a personal member link. Written only by the definers in migration 0237.
export const communityMemberInviteReferrals = pgTable("community_member_invite_referrals", {
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  inviteeId: text("invitee_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  inviterId: text("inviter_id").notNull(),
  applicationId: uuid("application_id").references(() => communityApplications.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.inviteeId] }),
  foreignKey({ name: "community_member_invite_referral_inviter_fk", columns: [t.tenantId, t.communityId, t.inviterId],
    foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
  index("community_member_invite_referral_inviter_idx").on(t.tenantId, t.communityId, t.inviterId),
  index("community_member_invite_referral_application_idx").on(t.applicationId),
  check("community_member_invite_referral_distinct_people", sql`${t.inviteeId} <> ${t.inviterId}`),
]);

// PR 4b (C09/C10): forum. Every table carries tenant_id + community_id; members read through
// community_can_read and write only through the definers in migration 0038.
export const communityCategories = pgTable("community_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  name: text("name").notNull(), emoji: text("emoji"),
  position: integer("position").notNull().default(0),
  hostsOnly: boolean("hosts_only").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_categories_order_idx").on(t.communityId, t.position),
  check("community_category_name", sql`length(${t.name}) between 1 and 60`),
  check("community_category_emoji", sql`${t.emoji} is null or length(${t.emoji}) between 1 and 16`)]);

export const communityFiles = pgTable("community_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
  key: text("key").notNull(), name: text("name").notNull(), mime: text("mime").notNull(),
  size: integer("size").notNull(), checksum: text("checksum").notNull(),
  status: text("status", { enum: ["pending", "uploaded", "quarantined", "ready"] }).notNull().default("pending"),
  kind: text("kind", { enum: ["cover", "attachment"] }).notNull(),
  postId: uuid("post_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  uniqueIndex("community_files_key_idx").on(t.key), index("community_files_post_idx").on(t.postId),
  check("community_file_size", sql`${t.size} between 1 and 10485760`),
  check("community_file_checksum", sql`${t.checksum} ~ '^[a-f0-9]{64}$'`),
  check("community_file_status", sql`${t.status} in ('pending', 'uploaded', 'quarantined', 'ready')`),
  check("community_file_kind", sql`${t.kind} in ('cover', 'attachment')`),
  check("community_file_mime", sql`${t.mime} in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain') and (${t.kind} = 'attachment' or ${t.mime} in ('image/jpeg', 'image/png', 'image/webp'))`),
  check("community_file_key_scope", sql`${t.key} = 'workspaces/' || ${t.tenantId}::text || '/communities/' || ${t.communityId}::text || '/files/' || ${t.id}::text`),
  check("community_file_name", sql`length(${t.name}) between 1 and 200`)]);

// 0188: uploads for a community's picture (the event cover's scanned-upload steps: pending, uploaded, quarantined, ready). Staff of the ministry only;
// a replaced picture is retired, not deleted (storage clean-up is not part of this table, as for event and give-page covers).
export const communityPictureFiles = pgTable("community_picture_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  mime: text("mime", { enum: ["image/jpeg", "image/png", "image/webp"] }).notNull(),
  size: integer("size").notNull(),
  checksum: text("checksum").notNull(),
  status: text("status", { enum: ["pending", "uploaded", "quarantined", "ready"] }).notNull().default("pending"),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_picture_files_parent").on(t.tenantId, t.communityId),
  check("community_picture_file_mime", sql`${t.mime} in ('image/jpeg','image/png','image/webp')`),
  check("community_picture_file_name", sql`length(btrim(${t.name})) between 1 and 200`),
  check("community_picture_file_size", sql`${t.size} between 1 and 10485760`),
  check("community_picture_file_checksum", sql`${t.checksum} ~ '^[a-f0-9]{64}$'`),
  check("community_picture_file_status", sql`${t.status} in ('pending','uploaded','quarantined','ready')`),
  check("community_picture_file_key", sql`${t.key} = 'workspaces/' || ${t.tenantId}::text || '/communities/' || ${t.communityId}::text || '/picture/' || ${t.id}::text`),
]);

export const communityPosts = pgTable("community_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  categoryId: uuid("category_id").notNull().references(() => communityCategories.id),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  body: jsonb("body").$type<import("../lib/rich-text").RichDoc>().notNull(),
  bodyText: text("body_text").notNull().default(""),
  videoUrl: text("video_url"),
  coverFileId: uuid("cover_file_id").references(() => communityFiles.id, { onDelete: "set null" }),
  pinned: boolean("pinned").notNull().default(false),
  commentsOff: boolean("comments_off").notNull().default(false),
  likesOff: boolean("likes_off").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  editedAt: timestamp("edited_at", { withTimezone: true }),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  removedBy: text("removed_by").references(() => users.id, { onDelete: "set null" }),
  heldAt: timestamp("held_at", { withTimezone: true }),
  heldReason: text("held_reason", { enum: ["first_post", "banned_word"] }),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("community_post_held", sql`(${t.heldAt} is null) = (${t.heldReason} is null) and (${t.heldReason} is null or ${t.heldReason} in ('first_post', 'banned_word'))`),
  index("community_posts_feed_idx").on(t.communityId, t.pinned, t.createdAt),
  // C23: the category-filtered forum list and the per-author write limit (0129).
  index("community_posts_category_feed_idx").on(t.communityId, t.categoryId, t.pinned, t.createdAt),
  index("community_posts_author_recent_idx").on(t.communityId, t.authorId, t.createdAt),
  check("community_post_title", sql`length(${t.title}) between 1 and 200`),
  check("community_post_body", sql`jsonb_typeof(${t.body}) = 'object' and length(${t.body}::text) <= 100000`),
  check("community_post_body_text", sql`length(${t.bodyText}) <= 20000`),
  check("community_post_video", sql`${t.videoUrl} is null or (length(${t.videoUrl}) <= 500 and ${t.videoUrl} like 'https://%')`)]);

export const communityPostDetails = pgTable("community_post_details", {
  postId: uuid("post_id").primaryKey().references(() => communityPosts.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  details: jsonb("details").$type<import("../lib/forum").ForumPostDetailsInput>().notNull(),
}, t => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("community_post_details_object", sql`jsonb_typeof(${t.details}) = 'object'`),
]);

export const communityComments = pgTable("community_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  postId: uuid("post_id").notNull().references(() => communityPosts.id, { onDelete: "cascade" }),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  removedBy: text("removed_by").references(() => users.id, { onDelete: "set null" }),
  heldAt: timestamp("held_at", { withTimezone: true }),
  heldReason: text("held_reason", { enum: ["first_post", "banned_word"] }),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("community_comment_held", sql`(${t.heldAt} is null) = (${t.heldReason} is null) and (${t.heldReason} is null or ${t.heldReason} in ('first_post', 'banned_word'))`),
  index("community_comments_post_idx").on(t.postId, t.createdAt),
  index("community_comments_author_recent_idx").on(t.communityId, t.authorId, t.createdAt),
  check("community_comment_body", sql`length(${t.body}) between 1 and 5000`)]);

export const communityLikes = pgTable("community_likes", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  targetType: text("target_type", { enum: ["post", "comment"] }).notNull(),
  targetId: uuid("target_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.targetType, t.targetId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_likes_recent_idx").on(t.communityId, t.targetType, t.createdAt),
  check("community_like_target", sql`${t.targetType} in ('post', 'comment')`)]);

// C12a: member reports and the moderation history. Hosts read through community_is_host; writes only through
// the definers in migration 0039. Reporter ids are never returned to members.
export const communityReports = pgTable("community_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  reporterId: text("reporter_id").references(() => users.id, { onDelete: "set null" }),
  targetType: text("target_type", { enum: ["post", "comment", "member", "message", "dm_message", "live_comment"] }).notNull(),
  targetId: text("target_id").notNull(),
  reason: text("reason", { enum: ["spam", "harassment", "inappropriate", "other"] }).notNull(),
  note: text("note"),
  status: text("status", { enum: ["open", "dismissed", "actioned", "expired"] }).notNull().default("open"),
  needsEscalation: boolean("needs_escalation").notNull().default(false),
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
  decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  unique("community_reports_scope").on(t.tenantId, t.communityId, t.id),
  index("community_dm_reports_open_age_idx").on(t.createdAt, t.id).where(sql`${t.targetType} = 'dm_message' and ${t.status} = 'open'`),
  uniqueIndex("community_reports_open_idx").on(t.communityId, t.reporterId, t.targetType, t.targetId).where(sql`${t.status} = 'open'`),
  index("community_reports_queue_idx").on(t.communityId, t.status, t.targetType, t.targetId),
  index("community_reports_reporter_recent_idx").on(t.communityId, t.reporterId, t.createdAt),
  check("community_report_target", sql`${t.targetType} in ('post', 'comment', 'member', 'message', 'dm_message', 'live_comment') and length(${t.targetId}) between 1 and 200`),
  check("community_report_reason", sql`${t.reason} in ('spam', 'harassment', 'inappropriate', 'other')`),
  check("community_report_note", sql`${t.note} is null or length(${t.note}) between 1 and 500`),
  check("community_report_status", sql`${t.status} in ('open', 'dismissed', 'actioned', 'expired')`)]);

export const communityModerationActions = pgTable("community_moderation_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  subjectUserId: text("subject_user_id").references(() => users.id, { onDelete: "set null" }),
  detail: jsonb("detail").notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_moderation_actions_idx").on(t.communityId, t.createdAt),
  check("community_moderation_action", sql`${t.action} in ('report_dismiss', 'report_remove', 'held_approve', 'held_reject', 'mute', 'unmute', 'ban', 'unban', 'warn', 'appeal_approve', 'appeal_decline', 'message_remove', 'message_restore', 'message_pin', 'message_unpin', 'dm_evidence_view', 'report_expire', 'report_action', 'live_comment_approve', 'live_comment_hold', 'live_comment_hide', 'live_comment_delete', 'live_comment_pin', 'live_comment_unpin')`),
  check("community_moderation_target", sql`${t.targetType} in ('post', 'comment', 'member', 'message', 'dm_message', 'live_comment')`)]);

// C12b (migration 0040): warnings, appeals and edit history. Same model as reports: FORCE RLS, hosts and staff read,
// every write through a definer. Members never read revisions or other people's warnings and appeals.
export const communityWarnings = pgTable("community_warnings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  issuedBy: text("issued_by").references(() => users.id, { onDelete: "set null" }),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_warnings_user_idx").on(t.communityId, t.userId, t.createdAt),
  check("community_warning_reason", sql`length(${t.reason}) between 1 and 500`)]);

export const communityAppeals = pgTable("community_appeals", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  status: text("status", { enum: ["open", "approved", "declined"] }).notNull().default("open"),
  reply: text("reply"),
  decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  uniqueIndex("community_appeals_open_idx").on(t.communityId, t.userId).where(sql`${t.status} = 'open'`),
  index("community_appeals_queue_idx").on(t.communityId, t.status, t.createdAt),
  check("community_appeal_message", sql`length(${t.message}) between 1 and 1000`),
  check("community_appeal_reply", sql`${t.reply} is null or length(${t.reply}) between 1 and 500`),
  check("community_appeal_status", sql`${t.status} in ('open', 'approved', 'declined')`)]);

export const communityPostRevisions = pgTable("community_post_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  postId: uuid("post_id").notNull().references(() => communityPosts.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: jsonb("body").$type<import("../lib/rich-text").RichDoc>().notNull(),
  bodyText: text("body_text").notNull().default(""),
  savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_post_revisions_idx").on(t.postId, t.createdAt)]);

export const communityCommentRevisions = pgTable("community_comment_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  commentId: uuid("comment_id").notNull().references(() => communityComments.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_comment_revisions_idx").on(t.commentId, t.createdAt)]);

// PR 3 (C05): Discover read projection (ADR 0013 §7). A row exists only while the resource qualifies.
export const discoverListings = pgTable("discover_listings", {
  resourceType: text("resource_type").notNull(),
  resourceId: uuid("resource_id").notNull(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  tagline: text("tagline"),
  hostName: text("host_name").notNull(),
  pricing: text("pricing").notNull(),
  admission: text("admission").array().notNull(),
  searchText: text("search_text").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // 0100: unified Discover. Sanitized public fields only; the approval state lives in discover_controls and is applied again at read time.
  summary: text("summary"), category: text("category"), language: text("language"), audience: text("audience"), isFree: boolean("is_free").notNull().default(true), contentHash: text("content_hash"),
  // 0190: the list price the Discover price sorts order by and the phone rows show, in minor units with its currency. 0 (no currency) for a free listing;
  // null when the amount is not known (a paid community), which sorts last. The same price the item's public page shows.
  priceCents: integer("price_cents"), priceCurrency: text("price_currency"),
}, (t) => [primaryKey({ columns: [t.resourceType, t.resourceId] }),
  index("discover_listings_order_idx").on(t.resourceType, t.updatedAt, t.resourceId),
  check("discover_resource_type", sql`${t.resourceType} in ('community','course','product')`),
  check("discover_listing_public_fields", sql`(${t.summary} is null or length(${t.summary}) <= 280) and (${t.language} is null or ${t.language} ~ '^[a-z]{2,3}$')`),
  check("discover_listing_price", sql`(${t.priceCents} is null or ${t.priceCents} >= 0) and (${t.priceCurrency} is null or ${t.priceCurrency} in ('USD','EUR','GBP','RON'))`)]);

// C15a (migration 0041): in-app notifications. Members read only their own rows; every write is a definer
// (plus one staff INSERT for application decisions). Likes and the host queue are grouped into one unread row.
// C15b: one row per email to send. Holds no address and no message text; the worker resolves both at send time.
export const communityEmailDeliveries = pgTable("community_email_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  recipientId: text("recipient_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["instant", "digest"] as const }).notNull(),
  notificationId: uuid("notification_id"),
  windowStart: timestamp("window_start", { withTimezone: true }), windowEnd: timestamp("window_end", { withTimezone: true }),
  idempotencyKey: text("idempotency_key").notNull(),
  status: text("status", { enum: ["queued", "sending", "sent", "failed", "skipped"] as const }).notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  feedbackHash: text("feedback_hash"),
  feedbackMask: text("feedback_mask"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  uniqueIndex("community_email_deliveries_key_idx").on(t.idempotencyKey),
  index("community_email_deliveries_due_idx").on(t.status, t.lockedUntil, t.createdAt),
  check("community_email_delivery_kind", sql`${t.kind} in ('instant', 'digest') and (${t.kind} = 'instant') = (${t.notificationId} is not null)`),
  check("community_email_delivery_status", sql`${t.status} in ('queued', 'sending', 'sent', 'failed', 'skipped')`),
  check("community_email_delivery_error", sql`${t.lastError} is null or length(${t.lastError}) <= 40`)]);

export const communityEmailFeedback = pgTable("community_email_feedback", {
  eventId: uuid("event_id").primaryKey(),
  deliveryId: uuid("delivery_id").notNull(),
  outcome: text("outcome").notNull(),
}, t => [
  uniqueIndex("community_email_feedback_delivery_outcome_idx").on(t.deliveryId, t.outcome),
  check("community_email_feedback_outcome", sql`${t.outcome} in ('soft_bounce', 'hard_bounce', 'complaint')`),
]);

export const communityEmailFeedbackGrants = pgTable("community_email_feedback_grants", {
  token: uuid("token").primaryKey(),
  transactionId: text("transaction_id").notNull(),
});

export const communityEmailSuppressions = pgTable("community_email_suppressions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  addressHash: text("address_hash").notNull(),
  maskedAddress: text("masked_address").notNull(),
  reason: text("reason").notNull(),
  softCount: integer("soft_count").notNull().default(0),
  blockedAt: timestamp("blocked_at", { withTimezone: true }),
}, t => [
  uniqueIndex("community_email_suppression_address_idx").on(t.tenantId, t.addressHash),
  check("community_email_suppression_reason", sql`${t.reason} in ('soft_bounce', 'hard_bounce', 'complaint')`),
]);

export const communityNotifications = pgTable("community_notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  recipientId: text("recipient_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["reply", "thread_reply", "like", "application", "warning", "held_decision", "appeal_decision", "host_queue", "live"] as const }).notNull(),
  targetType: text("target_type", { enum: ["post", "comment", "application", "warning", "appeal", "community", "live"] as const }).notNull(),
  targetId: text("target_id").notNull(),
  postId: uuid("post_id"),
  actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
  actorCount: integer("actor_count").notNull().default(1),
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  inApp: boolean("in_app").notNull().default(true),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  uniqueIndex("community_chat_notifications_group_idx").on(t.recipientId,t.communityId,t.kind,t.targetType,t.targetId,t.inApp).where(sql`${t.kind} in ('chat_mention','chat_reply','dm') and ${t.readAt} is null`),
  index("community_notifications_inbox_idx").on(t.recipientId, t.communityId, t.readAt, t.createdAt.desc()),
  uniqueIndex("community_notifications_like_group_idx").on(t.recipientId, t.communityId, t.targetType, t.targetId, t.inApp).where(sql`${t.kind} = 'like' and ${t.readAt} is null`),
  uniqueIndex("community_notifications_queue_group_idx").on(t.recipientId, t.communityId, t.inApp).where(sql`${t.kind} = 'host_queue' and ${t.readAt} is null`),
  check("community_notification_kind", sql`${t.kind} in ('reply', 'thread_reply', 'like', 'application', 'warning', 'held_decision', 'appeal_decision', 'host_queue', 'chat_mention', 'chat_reply', 'dm', 'live', 'archived')`),
  check("community_notification_target", sql`${t.targetType} in ('post', 'comment', 'application', 'warning', 'appeal', 'community', 'message', 'dm_conversation', 'channel', 'live') and length(${t.targetId}) between 1 and 200`),
  check("community_notification_count", sql`${t.actorCount} >= 1`)]);

// Social provider integration layer (migration 0051). Foundation only: nothing here can reach a provider.
// Provider credentials are stored ONLY as sealed envelopes (src/server/social/credential-envelope.ts).
export const socialConnectionStatuses = ["active", "disabled", "revoked"] as const;
export const socialPostStatuses = ["draft", "scheduled", "publishing", "published", "failed", "cancelled", "unknown"] as const;
export const socialConnections = pgTable("social_connections", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  provider: text("provider").$type<"zernio" | "fake">().notNull(), platform: text("platform").$type<SocialPlatform>().notNull(),
  externalAccountRef: text("external_account_ref").notNull(), displayName: text("display_name"),
  status: text("status").$type<typeof socialConnectionStatuses[number]>().notNull().default("active"),
  health: text("health").$type<"unknown" | "healthy" | "degraded" | "failing">().notNull().default("unknown"),
  healthCode: text("health_code"), healthCheckedAt: timestamp("health_checked_at", { withTimezone: true }),
  credentialEnvelope: jsonb("credential_envelope").$type<Record<string, unknown>>().notNull(),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  // One live row per provider account across ALL tenants: an account can never feed two ministries.
  uniqueIndex("social_connections_account_idx").on(t.provider, t.externalAccountRef).where(sql`${t.status} <> 'revoked'`),
  index("social_connections_tenant_idx").on(t.tenantId, t.createdAt),
  check("social_connection_provider", sql`${t.provider} in ('zernio', 'fake')`),
  check("social_connection_platform", sql`${t.platform} in (${sql.raw(socialPlatforms.map(platform => "'" + platform + "'").join(", "))})`),
  check("social_connection_status", sql`${t.status} in ('active', 'disabled', 'revoked')`),
  check("social_connection_health", sql`${t.health} in ('unknown', 'healthy', 'degraded', 'failing') and (${t.healthCode} is null or ${t.healthCode} ~ '^[a-z0-9_.-]{1,60}$')`),
  check("social_connection_fields", sql`length(${t.externalAccountRef}) between 1 and 200 and (${t.displayName} is null or length(${t.displayName}) between 1 and 120)`),
  // Shape only: a sealed envelope has these keys and nothing resembling a plain token field.
  check("social_connection_envelope", sql`jsonb_typeof(${t.credentialEnvelope}) = 'object' and ${t.credentialEnvelope} ?& array['version', 'keyId', 'binding', 'iv', 'tag', 'ciphertext'] and not (${t.credentialEnvelope} ?| array['secret', 'token', 'apiKey', 'accessToken']) and octet_length(${t.credentialEnvelope}::text) <= 4096`),
]);
/** CW-11: the members a campaign's owners/admins put on its follow-up team; suggested first when assigning that campaign's cases.
 * It grants nothing: who can see or work a case is still decided by followup_cases' own policy and definers. */
export const campaignFollowupTeam = pgTable("campaign_followup_team", {
  tenantId: uuid("tenant_id").notNull(), campaignId: uuid("campaign_id").notNull(), userId: text("user_id").notNull(),
  addedBy: text("added_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.campaignId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
]);

export const socialSchedules = pgTable("social_schedules", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  platform: text("platform").$type<SocialPlatform>(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull(),
  slots: jsonb("slots").$type<WeeklySlot[]>().notNull(),
  /** Natural posting times (M18): queue posts go out a few minutes after the slot time, inside the slot. */
  natural: boolean("natural").notNull().default(false),
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("social_schedule_scope_idx").on(t.tenantId, sql`coalesce(${t.platform}, '')`).where(sql`${t.archivedAt} is null`),
  check("social_schedule_platform", sql`${t.platform} in (${sql.raw(socialPlatforms.map(platform => "'" + platform + "'").join(", "))})`),
  check("social_schedule_shape", sql`length(${t.name}) between 1 and 120 and length(${t.timezone}) between 1 and 80
    and jsonb_typeof(${t.slots}) = 'array' and jsonb_array_length(${t.slots}) between 1 and 84 and ${t.version} > 0`),
]);
export const socialDrafts = pgTable("social_drafts", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  document: jsonb("document").$type<ComposerInput>().notNull(),
  status: text("status").$type<"draft" | "submitted" | "cancelled">().notNull().default("draft"),
  version: integer("version").notNull().default(1),
  reviewHash: text("review_hash"),
  reviewBy: text("review_by").references(() => users.id),
  reviewExpires: timestamp("review_expires", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  index("social_drafts_planner_idx").on(t.tenantId, t.status, t.updatedAt, t.id),
  check("social_draft_shape", sql`${t.status} in ('draft', 'submitted', 'cancelled') and ${t.version} > 0
    and jsonb_typeof(${t.document}) = 'object' and octet_length(${t.document}::text) <= 1100000
    and ((${t.reviewHash} is null and ${t.reviewBy} is null and ${t.reviewExpires} is null)
      or (${t.status} = 'draft' and ${t.reviewHash} ~ '^[0-9a-f]{64}$' and ${t.reviewHash} is not null and ${t.reviewBy} is not null and ${t.reviewExpires} is not null))`),
]);
export const socialPostErrorCodes = ["PROVIDER_AUTH", "PROVIDER_REJECTED", "PROVIDER_CONFLICT", "PROVIDER_UNAVAILABLE", "PROVIDER_RATE_LIMITED", "MAX_ATTEMPTS", "IDEMPOTENCY_WINDOW_EXPIRED", "CONNECTION_UNAVAILABLE", "PARTIAL_PUBLISH", "DISABLED", "CREDENTIAL_UNAVAILABLE", "UNCONFIRMED", "MEDIA_UNAVAILABLE", "MEDIA_URL_EXPIRED"] as const;
export const socialPosts = pgTable("social_posts", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  connectionId: uuid("connection_id").notNull(),
  draftId: uuid("draft_id"),
  scheduleId: uuid("schedule_id"),
  displayTimezone: text("display_timezone").notNull().default("UTC"),
  delivery: jsonb("delivery").$type<DeliveryPayload>(),
  repeatNumber: integer("repeat_number").notNull().default(0),
  status: text("status").$type<typeof socialPostStatuses[number]>().notNull().default("draft"),
  content: text("content").notNull(), media: jsonb("media").$type<{ kind: "image" | "video"; url: string }[]>().notNull().default(sql`'[]'::jsonb`),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
  // One per logical post; sent to the provider on every attempt.
  idempotencyKey: text("idempotency_key").notNull(),
  attempts: integer("attempts").notNull().default(0), maxAttempts: integer("max_attempts").notNull().default(5),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  lockedAt: timestamp("locked_at", { withTimezone: true }), lockToken: uuid("lock_token"),
  providerPostRef: text("provider_post_ref"), providerPostUrl: text("provider_post_url"), publishedAt: timestamp("published_at", { withTimezone: true }),
  lastErrorCode: text("last_error_code"),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  unique("social_posts_tenant_connection_id_key").on(t.tenantId, t.connectionId, t.id),
  foreignKey({ columns: [t.tenantId, t.connectionId], foreignColumns: [socialConnections.tenantId, socialConnections.id] }),
  foreignKey({ columns: [t.tenantId, t.draftId], foreignColumns: [socialDrafts.tenantId, socialDrafts.id] }),
  foreignKey({ columns: [t.tenantId, t.scheduleId], foreignColumns: [socialSchedules.tenantId, socialSchedules.id] }),
  uniqueIndex("social_posts_draft_destination_idx").on(t.tenantId, t.draftId, t.connectionId, t.repeatNumber),
  index("social_posts_schedule_queue_idx").on(t.tenantId, t.scheduleId, t.scheduledFor),
  check("social_post_delivery", sql`(${t.draftId} is null and ${t.delivery} is null and ${t.scheduleId} is null and ${t.repeatNumber} = 0)
    or (${t.draftId} is not null and ${t.delivery} is not null and jsonb_typeof(${t.delivery}) = 'object'
      and octet_length(${t.delivery}::text) <= 70000 and ${t.media} = '[]'::jsonb and ${t.repeatNumber} between 0 and 52)`),
  uniqueIndex("social_posts_idempotency_idx").on(t.tenantId, t.idempotencyKey),
  index("social_posts_due_idx").on(t.status, t.nextAttemptAt).where(sql`${t.status} in ('scheduled', 'publishing')`),
  index("social_posts_tenant_idx").on(t.tenantId, t.status, t.scheduledFor),
  index("social_posts_provider_ref_idx").on(t.tenantId, t.connectionId, t.providerPostRef).where(sql`${t.providerPostRef} is not null`),
  check("social_post_status", sql`${t.status} in ('draft', 'scheduled', 'publishing', 'published', 'failed', 'cancelled', 'unknown')`),
  check("social_post_url", sql`${t.providerPostUrl} is null or (${t.providerPostUrl} ~ '^https://' and length(${t.providerPostUrl}) <= 2048)`),
  check("social_post_content", sql`((${t.draftId} is null and length(${t.content}) between 1 and 10000) or (${t.draftId} is not null and length(${t.content}) <= 100000)) and jsonb_typeof(${t.media}) = 'array' and jsonb_array_length(${t.media}) <= 10 and octet_length(${t.media}::text) <= 8192`),
  check("social_post_counters", sql`${t.attempts} >= 0 and ${t.maxAttempts} between 1 and 10 and ${t.attempts} <= ${t.maxAttempts} and ${t.version} >= 1`),
  check("social_post_key", sql`length(${t.idempotencyKey}) between 8 and 100`),
  check("social_post_error", sql`${t.lastErrorCode} is null or ${t.lastErrorCode} in ('PROVIDER_AUTH', 'PROVIDER_REJECTED', 'PROVIDER_CONFLICT', 'PROVIDER_UNAVAILABLE', 'PROVIDER_RATE_LIMITED', 'MAX_ATTEMPTS', 'IDEMPOTENCY_WINDOW_EXPIRED', 'CONNECTION_UNAVAILABLE', 'PARTIAL_PUBLISH', 'DISABLED', 'CREDENTIAL_UNAVAILABLE', 'UNCONFIRMED', 'MEDIA_UNAVAILABLE', 'MEDIA_URL_EXPIRED', 'MEDIA_FETCH_FAILED')`),
  // Shape per state. The trigger in migration 0051 adds the legal transitions.
  check("social_post_state_shape", sql`(${t.status} <> 'scheduled' or (${t.scheduledFor} is not null and ${t.nextAttemptAt} is not null and ${t.lockToken} is null and ${t.lockedAt} is null))
    and (${t.status} <> 'publishing' or (${t.firstAttemptAt} is not null and ((${t.lockToken} is not null and ${t.lockedAt} is not null) or (${t.lockToken} is null and ${t.lockedAt} is null and ${t.providerPostRef} is not null and ${t.nextAttemptAt} is not null))))
    and (${t.status} = 'publishing' or (${t.lockToken} is null and ${t.lockedAt} is null))
    and (${t.status} <> 'scheduled' or ${t.providerPostRef} is null)
    and (${t.status} <> 'published' or (${t.providerPostRef} is not null and ${t.publishedAt} is not null))
    and (${t.status} <> 'failed' or ${t.lastErrorCode} is not null)`),
]);
/**
 * A person's private calendar subscription link for their ministry's scheduled social posts (title and time only). One per person per ministry,
 * opt-in, revocable. Only the SHA-256 of the link's secret is stored; the secret is shown once. Leaving the ministry removes it.
 */
export const socialCalendarFeeds = pgTable("social_calendar_feeds", {
  tenantId: uuid("tenant_id").notNull(), userId: text("user_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ name: "social_calendar_feed_pk", columns: [t.tenantId, t.userId] }),
  uniqueIndex("social_calendar_feed_token_idx").on(t.tokenHash),
  foreignKey({ name: "social_calendar_feed_membership_fk", columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  check("social_calendar_feed_token", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
]);
export const socialWebhookEvents = pgTable("social_webhook_events", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  connectionId: uuid("connection_id").notNull(), provider: text("provider").notNull(), providerEventId: text("provider_event_id").notNull(),
  eventType: text("event_type").notNull(), externalAccountRef: text("external_account_ref").notNull(), subjectRef: text("subject_ref"),
  // Allow-listed, content-free: platform and error category only. No message text, sender names or comment bodies are ever stored.
  detail: jsonb("detail").$type<{ platform?: string; errorCategory?: string; correlationKey?: string; activityRef?: string; publishedPostRef?: string }>().notNull().default(sql`'{}'::jsonb`),
  bodyHash: text("body_hash").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.connectionId], foreignColumns: [socialConnections.tenantId, socialConnections.id] }),
  // Replay protection: one row per provider event id. Duplicates insert nothing.
  uniqueIndex("social_webhook_events_event_idx").on(t.tenantId, t.provider, t.providerEventId),
  index("social_webhook_events_received_idx").on(t.tenantId, t.receivedAt),
  check("social_webhook_provider", sql`${t.provider} in ('zernio', 'fake')`),
  check("social_webhook_fields", sql`length(${t.providerEventId}) between 1 and 200 and length(${t.eventType}) between 1 and 100 and length(${t.externalAccountRef}) between 1 and 200 and (${t.subjectRef} is null or length(${t.subjectRef}) between 1 and 200)`),
  check("social_webhook_detail", sql`jsonb_typeof(${t.detail}) = 'object' and octet_length(${t.detail}::text) <= 512 and not (${t.detail} ?| array['text', 'message', 'body', 'sender', 'name', 'content'])`),
  check("social_webhook_body_hash", sql`${t.bodyHash} ~ '^[a-f0-9]{64}$'`),
]);

// Personal Office connections store grants and references. Credentials belong to the provider.
export const officeConnections = pgTable("office_connections", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  ownerUserId: text("owner_user_id").notNull().references(() => users.id),
  kind: text("kind").$type<"mail" | "calendar" | "files">().notNull(),
  provider: text("provider").$type<"fake" | "zernio">().notNull(),
  externalAccountRef: text("external_account_ref").notNull(),
  platform: text("platform").$type<"google" | "microsoft">(),
  profileRef: text("profile_ref"),
  health: text("health").$type<"healthy" | "unavailable" | "reconnect_needed">().notNull().default("reconnect_needed"),
  grants: integer("grants").notNull().default(0),
  noticeVersion: integer("notice_version"),
  /** The calendar this admin last created an event in. A reference only, never event content. */
  writeCalendarRef: text("write_calendar_ref"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("office_connection_account_idx").on(t.tenantId, t.ownerUserId, t.kind, t.provider, t.externalAccountRef),
  unique("office_connection_owner_key").on(t.tenantId, t.ownerUserId, t.id),
  uniqueIndex("office_connection_personal_kind_idx").on(t.tenantId, t.ownerUserId, t.kind).where(sql`${t.platform} is not null and ${t.kind} <> 'files'`),
  uniqueIndex("office_connection_personal_files_platform_idx").on(t.tenantId, t.ownerUserId, t.kind, t.platform).where(sql`${t.platform} is not null and ${t.kind} = 'files'`),
  // One account serves several uses of one person in one ministry, so this is no unique index: a trigger (office_one_account) keeps an account to its person.
  index("office_connection_provider_account_idx").on(t.provider, t.externalAccountRef).where(sql`${t.platform} is not null`),
  foreignKey({ name: "office_connection_member_fk", columns: [t.tenantId, t.ownerUserId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  check("office_connection_kind", sql`${t.kind} in ('mail', 'calendar', 'files')`),
  check("office_connection_provider", sql`${t.provider} in ('fake', 'zernio')`),
  check("office_connection_ref", sql`length(${t.externalAccountRef}) between 1 and 200`),
  check("office_connection_write_calendar", sql`${t.writeCalendarRef} is null or length(${t.writeCalendarRef}) between 1 and 200`),
  check("office_connection_grant_shape", sql`${t.health} in ('healthy','unavailable','reconnect_needed')
    and (${t.grants} = 0 or (${t.kind} = 'mail' and ${t.grants} = 1) or (${t.kind} = 'calendar' and ${t.grants} in (2, 10)) or (${t.kind} = 'files' and ${t.grants} = 4))
    and ((${t.platform} is null and ${t.profileRef} is null and ${t.noticeVersion} is null and ${t.grants} = 0 and ${t.health} = 'reconnect_needed')
      or (${t.platform} is not null and ${t.platform} in ('google','microsoft') and ${t.profileRef} is not null and length(${t.profileRef}) between 1 and 200 and ${t.noticeVersion} is not null and ${t.noticeVersion} > 0))
    and (${t.health} <> 'healthy' or ${t.grants} <> 0)`),
]);

/** Accounts still to be disconnected at the provider. It outlives the membership and the ministry rows, so it has no foreign keys. Written by database
 * triggers and read through definer functions only (office_release_claim and friends). */
export const officeReleases = pgTable("office_releases", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  ownerUserId: text("owner_user_id").notNull(),
  provider: text("provider").$type<"fake" | "zernio">().notNull(),
  platform: text("platform").$type<"google" | "microsoft">().notNull(),
  profileRef: text("profile_ref").notNull(),
  kind: text("kind").$type<"mail" | "calendar" | "files">().notNull(),
  /** Null while only an unfinished handoff is known. */
  externalAccountRef: text("external_account_ref"),
  handoffRef: text("handoff_ref"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  nextTryAt: timestamp("next_try_at", { withTimezone: true }).notNull().defaultNow(),
  tries: integer("tries").notNull().default(0),
}, t => [
  uniqueIndex("office_release_account_idx").on(t.provider, t.externalAccountRef).where(sql`${t.externalAccountRef} is not null`),
  index("office_release_due_idx").on(t.nextTryAt),
  check("office_release_shape", sql`${t.externalAccountRef} is not null or ${t.handoffRef} is not null`),
]);

// Events created in Harvest, so only those can be edited or deleted. References and a time only: no title, notes or attendees, and no link to a contact.
export const officeCalendarEvents = pgTable("office_calendar_events", {
  tenantId: uuid("tenant_id").notNull(),
  ownerUserId: text("owner_user_id").notNull(),
  connectionId: uuid("connection_id").notNull(),
  calendarRef: text("calendar_ref").notNull(),
  eventRef: text("event_ref").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.ownerUserId, t.connectionId, t.calendarRef, t.eventRef] }),
  foreignKey({ name: "office_calendar_event_connection_fk", columns: [t.tenantId, t.ownerUserId, t.connectionId], foreignColumns: [officeConnections.tenantId, officeConnections.ownerUserId, officeConnections.id] }).onDelete("cascade"),
  check("office_calendar_event_ref", sql`length(${t.calendarRef}) between 1 and 200 and length(${t.eventRef}) between 1 and 200`),
]);

export const officeConnectAttempts = pgTable("office_connect_attempts", {
  tenantId: uuid("tenant_id").notNull(),
  ownerUserId: text("owner_user_id").notNull(),
  id: uuid("id").notNull(),
  kind: text("kind").$type<"mail" | "calendar" | "files">().notNull(),
  platform: text("platform").$type<"google" | "microsoft">().notNull(),
  connectionId: uuid("connection_id"),
  provider: text("provider").$type<"fake" | "zernio">().notNull(),
  profileRef: text("profile_ref").notNull(),
  handoffRef: text("handoff_ref").notNull(),
  noticeVersion: integer("notice_version").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.ownerUserId, t.id] }),
  uniqueIndex("office_attempt_personal_kind_idx").on(t.tenantId, t.ownerUserId, t.kind).where(sql`${t.kind} <> 'files'`),
  uniqueIndex("office_attempt_personal_files_platform_idx").on(t.tenantId, t.ownerUserId, t.kind, t.platform).where(sql`${t.kind} = 'files'`),
  foreignKey({ name: "office_attempt_member_fk", columns: [t.tenantId, t.ownerUserId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  foreignKey({ name: "office_attempt_connection_fk", columns: [t.tenantId, t.ownerUserId, t.connectionId], foreignColumns: [officeConnections.tenantId, officeConnections.ownerUserId, officeConnections.id] }).onDelete("cascade"),
  check("office_attempt_shape", sql`${t.kind} in ('mail','calendar','files') and ${t.platform} in ('google','microsoft') and ${t.provider} in ('fake','zernio')
    and length(${t.profileRef}) between 1 and 200 and length(${t.handoffRef}) between 1 and 200 and ${t.noticeVersion} > 0`),
]);

export const officeThreadMarkers = pgTable("office_thread_markers", {
  tenantId: uuid("tenant_id").notNull(),
  ownerUserId: text("owner_user_id").notNull(),
  connectionId: uuid("connection_id").notNull(),
  threadRef: text("thread_ref").notNull(),
  read: boolean("read").notNull().default(false),
  starred: boolean("starred").notNull().default(false),
  contactId: uuid("contact_id"),
}, t => [
  primaryKey({ columns: [t.tenantId, t.ownerUserId, t.connectionId, t.threadRef] }),
  foreignKey({ name: "office_marker_connection_fk", columns: [t.tenantId, t.ownerUserId, t.connectionId], foreignColumns: [officeConnections.tenantId, officeConnections.ownerUserId, officeConnections.id] }).onDelete("cascade"),
  foreignKey({ name: "office_marker_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  check("office_marker_ref", sql`length(${t.threadRef}) between 1 and 200`),
]);

export const officeContactReferences = pgTable("office_contact_references", {
  tenantId: uuid("tenant_id").notNull(),
  ownerUserId: text("owner_user_id").notNull(),
  connectionId: uuid("connection_id").notNull(),
  contactId: uuid("contact_id").notNull(),
  kind: text("kind").$type<"event" | "file">().notNull(),
  itemRef: text("item_ref").notNull(),
  name: text("name"),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
}, t => [
  primaryKey({ columns: [t.tenantId, t.ownerUserId, t.connectionId, t.contactId, t.kind, t.itemRef] }),
  foreignKey({ name: "office_reference_connection_fk", columns: [t.tenantId, t.ownerUserId, t.connectionId], foreignColumns: [officeConnections.tenantId, officeConnections.ownerUserId, officeConnections.id] }).onDelete("cascade"),
  foreignKey({ name: "office_reference_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  check("office_reference_shape", sql`length(${t.itemRef}) between 1 and 200 and
    ((${t.kind} = 'file' and ${t.name} is not null and length(${t.name}) between 1 and 500 and ${t.startsAt} is null and ${t.endsAt} is null)
    or (${t.kind} = 'event' and ${t.name} is null and ${t.startsAt} is not null and ${t.endsAt} is not null and ${t.startsAt} < ${t.endsAt}))`),
]);

// Counter only: no visitor identifiers, headers, per-scan row or sub-day timestamp.
export const campaignScanDays = pgTable("campaign_scan_days", {
  tenantId: uuid("tenant_id").notNull(), campaignId: uuid("campaign_id").notNull(),
  day: date("day").notNull(), count: integer("count").notNull().default(0),
}, t => [primaryKey({ columns: [t.tenantId, t.campaignId, t.day] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  check("campaign_scan_count", sql`${t.count} >= 0`),
]);

// Community Live event metadata and the revision counter serialized by the event row lock.
export const communityLiveEvents = pgTable("community_live_events", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  communityId: uuid("community_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  title: text("title").notNull(), providerVideoId: text("provider_video_id").notNull(),
  scheduledStart: timestamp("scheduled_start", { withTimezone: true }).notNull(),
  scheduledEnd: timestamp("scheduled_end", { withTimezone: true }),
  state: text("state", { enum: ["draft", "scheduled", "live", "ended", "replay", "cancelled"] }).notNull().default("draft"),
  commentsMode: text("comments_mode", { enum: ["held", "open", "off"] }).notNull().default("held"),
  commentRev: bigint("comment_rev", { mode: "bigint" }).notNull().default(sql`0`),
  donationSlot: text("donation_slot"),
  coverFileId: uuid("cover_file_id").references(() => communityPictureFiles.id, { onDelete: "set null" }), prayersEnabled: boolean("prayers_enabled").notNull().default(true), reminderMinutes: integer("reminder_minutes"),
  // 0389: the manager's own yes to show this stream (title and time only) on the ministry's public page.
  publicPage: boolean("public_page").notNull().default(false),
  startedAt: timestamp("started_at", { withTimezone: true }), endedAt: timestamp("ended_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  unique("community_live_event_scope").on(t.tenantId, t.communityId, t.id),
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }),
  index("community_live_schedule_idx").on(t.tenantId, t.communityId, t.scheduledStart, t.id),
  check("community_live_title", sql`length(trim(${t.title})) between 1 and 120`),
  check("community_live_video", sql`${t.providerVideoId} ~ '^[A-Za-z0-9_-]{11}$'`),
  check("community_live_state", sql`${t.state} in ('draft','scheduled','live','ended','replay','cancelled')`),
  check("community_live_comments", sql`${t.commentsMode} in ('held','open','off')`),
  check("community_live_reminder_minutes", sql`${t.reminderMinutes} in (15, 60, 1440)`),
  check("community_live_reserved", sql`${t.donationSlot} is null`),
  check("community_live_version", sql`${t.version} >= 1`),
  check("community_live_schedule", sql`${t.scheduledEnd} is null or ${t.scheduledEnd} > ${t.scheduledStart}`),
  check("community_live_started", sql`${t.state} not in ('live','ended','replay') or ${t.startedAt} is not null`),
  check("community_live_ended", sql`${t.state} not in ('ended','replay') or ${t.endedAt} is not null`)]);

export const communityLiveHeartbeats = pgTable("community_live_heartbeats", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  eventId: uuid("event_id").notNull(), userId: text("user_id").notNull(),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.eventId, t.userId] }),
  foreignKey({ name: "community_live_heartbeat_event_fk", columns: [t.tenantId, t.communityId, t.eventId],
    foreignColumns: [communityLiveEvents.tenantId, communityLiveEvents.communityId, communityLiveEvents.id] }).onDelete("cascade"),
  foreignKey({ name: "community_live_heartbeat_member_fk", columns: [t.tenantId, t.communityId, t.userId],
    foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
  index("community_live_heartbeat_seen_idx").on(t.seenAt),
]);

export const communityLiveNotes = pgTable("community_live_notes", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), eventId: uuid("event_id").notNull(),
  docId: uuid("doc_id").references(() => docs.id, { onDelete: "set null" }),
  snapshot: jsonb("snapshot"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
}, t => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.eventId] }),
  foreignKey({ name: "community_live_notes_event_fk", columns: [t.tenantId, t.communityId, t.eventId],
    foreignColumns: [communityLiveEvents.tenantId, communityLiveEvents.communityId, communityLiveEvents.id] }).onDelete("cascade"),
  index("community_live_notes_doc").on(t.docId),
  check("community_live_notes_snapshot", sql`(${t.snapshot} is null and ${t.publishedAt} is null)
    or (${t.publishedAt} is not null and ${t.snapshot} is not null and jsonb_typeof(${t.snapshot}) = 'object'
      and pg_column_size(${t.snapshot}) <= 134217728)`),
]);

export const communityLiveDonationLinks = pgTable("community_live_donation_links", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), eventId: uuid("event_id").notNull(),
  url: text("url").notNull(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.eventId] }),
  foreignKey({ name: "community_live_donation_event_fk", columns: [t.tenantId, t.communityId, t.eventId],
    foreignColumns: [communityLiveEvents.tenantId, communityLiveEvents.communityId, communityLiveEvents.id] }).onDelete("cascade"),
  check("community_live_donation_https", sql`length(${t.url}) between 9 and 2048
    and ${t.url} ~ '^https://[^/?#@[:space:]]+([/?#]|$)' and ${t.url} !~ '[[:space:]]' and strpos(${t.url},chr(92)) = 0`),
]);

export const communityLiveComments = pgTable("community_live_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), eventId: uuid("event_id").notNull(),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  clientId: uuid("client_id").notNull(),
  body: text("body"),
  bodyHash: text("body_hash"),
  state: text("state", { enum: ["visible", "held", "hidden", "deleted"] }).notNull(),
  heldReason: text("held_reason", { enum: ["mode", "banned_word", "first_post", "moderator"] }),
  wasVisible: boolean("was_visible").notNull(),
  pinnedAt: timestamp("pinned_at", { withTimezone: true }),
  seq: bigint("seq", { mode: "bigint" }).notNull(),
  rev: bigint("rev", { mode: "bigint" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ name: "community_live_comment_event_fk", columns: [t.tenantId, t.communityId, t.eventId],
    foreignColumns: [communityLiveEvents.tenantId, communityLiveEvents.communityId, communityLiveEvents.id] }).onDelete("cascade"),
  unique("community_live_comment_client").on(t.tenantId, t.communityId, t.eventId, t.authorId, t.clientId),
  uniqueIndex("community_live_comment_seq").on(t.tenantId, t.communityId, t.eventId, t.seq),
  uniqueIndex("community_live_comment_rev").on(t.tenantId, t.communityId, t.eventId, t.rev),
  uniqueIndex("community_live_comment_pinned").on(t.tenantId, t.communityId, t.eventId).where(sql`${t.pinnedAt} is not null`),
  index("community_live_comment_author_recent").on(t.communityId, t.authorId, t.createdAt),
  index("community_live_comment_recent").on(t.communityId, t.createdAt),
  check("community_live_comment_revision", sql`${t.seq} > 0 and ${t.rev} >= ${t.seq}`),
  check("community_live_comment_state", sql`${t.state} in ('visible', 'held', 'hidden', 'deleted') and (${t.state} <> 'visible' or ${t.wasVisible}) and (${t.pinnedAt} is null or ${t.state} = 'visible')`),
  check("community_live_comment_hold", sql`(${t.state} = 'held') = (${t.heldReason} is not null) and (${t.heldReason} is null or ${t.heldReason} in ('mode', 'banned_word', 'first_post', 'moderator'))`),
  check("community_live_comment_body", sql`(${t.state} = 'deleted' and ${t.body} is null and ${t.bodyHash} is null) or
    (${t.state} <> 'deleted' and ${t.body} is not null and length(${t.body}) between 1 and 300 and octet_length(${t.body}) <= 1200 and ${t.bodyHash} ~ '^[0-9a-f]{64}$' and ${t.bodyHash} is not null)`),
]);

export const communityLivePrayers = pgTable("community_live_prayers", {
  id: uuid("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), eventId: uuid("event_id").notNull(),
  authorId: text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  envelope: jsonb("envelope").notNull(),
  identity: text("identity", { enum: ["named", "anonymous"] }).notNull(),
  wallOptIn: boolean("wall_opt_in").notNull(),
  onWall: boolean("on_wall").notNull().default(false),
  state: text("state", { enum: ["new", "in_prayer", "closed"] }).notNull().default("new"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [
  foreignKey({ name: "community_live_prayer_event_fk", columns: [t.tenantId, t.communityId, t.eventId],
    foreignColumns: [communityLiveEvents.tenantId, communityLiveEvents.communityId, communityLiveEvents.id] }).onDelete("cascade"),
  index("community_live_prayer_queue").on(t.tenantId, t.communityId, t.eventId, t.id),
  index("community_live_prayer_expiry").on(t.expiresAt, t.id),
  index("community_live_prayer_author").on(t.authorId, t.communityId, t.createdAt),
  check("community_live_prayer_identity", sql`${t.identity} in ('named','anonymous')`),
  check("community_live_prayer_state", sql`${t.state} in ('new','in_prayer','closed')`),
  check("community_live_prayer_wall", sql`not ${t.onWall} or (${t.wallOptIn} and ${t.state} <> 'closed')`),
]);

// NL-01 is identity-linked record keeping only; consent remains in contact_consents.
export const newsletterAudiences = pgTable("newsletter_audiences", {
 tenantId: uuid("tenant_id").notNull().references(()=>workspaces.tenantId), id:uuid("id").notNull().defaultRandom(),name:text("name").notNull(),
 createdBy:text("created_by").notNull().references(()=>users.id), createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.tenantId,t.id]}),check("newsletter_audience_name",sql`length(trim(${t.name})) between 1 and 100`)]);
export const newsletterLists = pgTable("newsletter_lists", {
 tenantId:uuid("tenant_id").notNull(),id:uuid("id").notNull().defaultRandom(),audienceId:uuid("audience_id").notNull(),name:text("name").notNull(),
 version:integer("version").notNull().default(1), createdBy:text("created_by").notNull().references(()=>users.id),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),archivedAt:timestamp("archived_at",{withTimezone:true}),
},t=>[primaryKey({columns:[t.tenantId,t.id]}),foreignKey({columns:[t.tenantId,t.audienceId],foreignColumns:[newsletterAudiences.tenantId,newsletterAudiences.id]}),check("newsletter_list_name",sql`length(trim(${t.name})) between 1 and 100`)]);
export const newsletterSubscribers = pgTable("newsletter_subscribers", {
 tenantId:uuid("tenant_id").notNull(),id:uuid("id").notNull().defaultRandom(),contactId:uuid("contact_id").notNull(),
 suppressed:boolean("suppressed").notNull().default(false),tags:text("tags").array().notNull().default(sql`'{}'::text[]`),
 createdBy:text("created_by").notNull().references(()=>users.id),
 version:integer("version").notNull().default(1),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.tenantId,t.id]}),uniqueIndex("newsletter_contact_unique").on(t.tenantId,t.contactId),
 foreignKey({columns:[t.tenantId,t.contactId],foreignColumns:[contacts.tenantId,contacts.id]}),
 check("newsletter_subscriber_version",sql`${t.version}>=1`),check("newsletter_tags_count",sql`cardinality(${t.tags})<=50`)]);
export const newsletterSubscriptions = pgTable("newsletter_subscriptions", {
 tenantId:uuid("tenant_id").notNull(),listId:uuid("list_id").notNull(),subscriberId:uuid("subscriber_id").notNull(),
 state:text("state",{enum:["subscribed","unsubscribed","bounced","suppressed"]}).notNull(),
 consentId:uuid("consent_id"),purpose:text("purpose").notNull().default("newsletter"),version:integer("version").notNull().default(1),
 createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.tenantId,t.listId,t.subscriberId]}),foreignKey({columns:[t.tenantId,t.listId],foreignColumns:[newsletterLists.tenantId,newsletterLists.id]}),
 foreignKey({columns:[t.tenantId,t.subscriberId],foreignColumns:[newsletterSubscribers.tenantId,newsletterSubscribers.id]}),
 foreignKey({columns:[t.tenantId,t.consentId],foreignColumns:[contactConsents.tenantId,contactConsents.id]}),
 check("newsletter_subscription_state",sql`${t.state} in ('subscribed','unsubscribed','bounced','suppressed')`),
 check("newsletter_subscription_purpose",sql`${t.purpose}='newsletter'`),check("newsletter_subscription_consent",sql`${t.state}<>'subscribed' or ${t.consentId} is not null`),
 check("newsletter_subscription_version",sql`${t.version}>=1`)]);
export const newsletterSegments = pgTable("newsletter_segments", {
 tenantId:uuid("tenant_id").notNull(),id:uuid("id").notNull().defaultRandom(),audienceId:uuid("audience_id").notNull(),savedViewId:uuid("saved_view_id").notNull(),savedViewVersion:integer("saved_view_version").notNull(),
 name:text("name").notNull(),createdBy:text("created_by").notNull().references(()=>users.id),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),archivedAt:timestamp("archived_at",{withTimezone:true}),
},t=>[primaryKey({columns:[t.tenantId,t.id]}),foreignKey({columns:[t.tenantId,t.audienceId],foreignColumns:[newsletterAudiences.tenantId,newsletterAudiences.id]}),
 foreignKey({columns:[t.tenantId,t.savedViewId],foreignColumns:[crmSavedViews.tenantId,crmSavedViews.id]}).onDelete("cascade"),check("newsletter_segment_view_version",sql`${t.savedViewVersion}>=1`),check("newsletter_segment_name",sql`length(trim(${t.name})) between 1 and 100`)]);

// Provenance follows CRM source access: owner/admin only, separate from member-readable subscriber metadata.
export const newsletterImportProvenance = pgTable("newsletter_import_provenance", {
 tenantId:uuid("tenant_id").notNull(),subscriberId:uuid("subscriber_id").notNull(),source:text("source").notNull(),
 importId:uuid("import_id"),rowNumber:integer("row_number"),importedAt:timestamp("imported_at",{withTimezone:true}),
 createdBy:text("created_by").notNull().references(()=>users.id),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.tenantId,t.subscriberId]}),foreignKey({columns:[t.tenantId,t.subscriberId],foreignColumns:[newsletterSubscribers.tenantId,newsletterSubscribers.id]}),
 foreignKey({columns:[t.tenantId,t.importId],foreignColumns:[crmImports.tenantId,crmImports.id]}),
 check("newsletter_import_provenance",sql`(${t.source}='manual' and ${t.importId} is null and ${t.rowNumber} is null and ${t.importedAt} is null) or (${t.source}='csv_import' and ${t.importId} is not null and ${t.rowNumber} is not null and ${t.rowNumber}>0 and ${t.importedAt} is not null)`)]);

// C11a: text channels. Application writes use the migration's narrow definers only.
export const communityChatState = pgTable("community_chat_state", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  rev: bigint("rev", { mode: "number" }).notNull().default(0),
}, t => [primaryKey({ columns: [t.tenantId,t.communityId] }), foreignKey({columns:[t.tenantId,t.communityId],foreignColumns:[communities.tenantId,communities.id]}).onDelete("cascade")]);
export const communityChannels = pgTable("community_channels", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  name: text("name").notNull(), emoji: text("emoji"), description: text("description"), position: integer("position").notNull().default(0),
  posting: text("posting").notNull().default("members"), accessMode: text("access_mode").notNull().default("all"), minRole: text("min_role").notNull().default("member"),
  slowModeSeconds: integer("slow_mode_seconds").notNull().default(0), lastRev: bigint("last_rev", {mode:"number"}).notNull().default(0),
  lastMessageAt: timestamp("last_message_at",{withTimezone:true}), archivedAt: timestamp("archived_at",{withTimezone:true}),
  createdBy: text("created_by").references(()=>users.id,{onDelete:"set null"}), createdAt: timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[unique("community_channels_scope").on(t.tenantId,t.communityId,t.id),
  foreignKey({columns:[t.tenantId,t.communityId],foreignColumns:[communities.tenantId,communities.id]}).onDelete("cascade"),
  index("community_channels_order_idx").on(t.communityId,t.position),
  check("community_channel_name",sql`length(trim(${t.name})) between 1 and 60`),
  check("community_channel_emoji",sql`${t.emoji} is null or length(${t.emoji}) <= 16`),
  check("community_channel_description",sql`${t.description} is null or length(${t.description}) <= 200`),
  check("community_channel_posting",sql`${t.posting} in ('members','hosts')`),
  check("community_channel_access",sql`${t.accessMode} in ('all','role','invite','tier','tag')`),
  check("community_channel_role",sql`${t.minRole} in ('member','contributor','moderator','admin','owner')`),
  check("community_channel_slow",sql`${t.slowModeSeconds} between 0 and 3600`)]);
export const communityChannelMembers = pgTable("community_channel_members", {
  tenantId: uuid("tenant_id").notNull(),communityId:uuid("community_id").notNull(),channelId:uuid("channel_id").notNull(),
  userId:text("user_id").notNull().references(()=>users.id,{onDelete:"cascade"}), addedBy:text("added_by").references(()=>users.id,{onDelete:"set null"}),
  createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.channelId,t.userId]}),foreignKey({columns:[t.tenantId,t.communityId],foreignColumns:[communities.tenantId,communities.id]}).onDelete("cascade"),
 foreignKey({columns:[t.tenantId,t.communityId,t.channelId],foreignColumns:[communityChannels.tenantId,communityChannels.communityId,communityChannels.id]}).onDelete("cascade")]);
export const communityMessages = pgTable("community_messages", {
  id:uuid("id").primaryKey().defaultRandom(),tenantId:uuid("tenant_id").notNull(),communityId:uuid("community_id").notNull(),channelId:uuid("channel_id").notNull(),
  authorId:text("author_id").references(()=>users.id,{onDelete:"set null"}), parentId:uuid("parent_id"),clientId:uuid("client_id").notNull(),
  body:text("body").notNull(),mentionIds:text("mention_ids").array().notNull().default(sql`ARRAY[]::text[]`),
  seq:bigint("seq",{mode:"number"}).notNull(),rev:bigint("rev",{mode:"number"}).notNull(),replyCount:integer("reply_count").notNull().default(0),
  editedAt:timestamp("edited_at",{withTimezone:true}),pinnedAt:timestamp("pinned_at",{withTimezone:true}),pinnedBy:text("pinned_by").references(()=>users.id,{onDelete:"set null"}),
  heldAt:timestamp("held_at",{withTimezone:true}),heldReason:text("held_reason"),
  deletedAt:timestamp("deleted_at",{withTimezone:true}),deletedBy:text("deleted_by").references(()=>users.id,{onDelete:"set null"}),deletedKind:text("deleted_kind"),purgeAfter:timestamp("purge_after",{withTimezone:true}),
  createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[unique("community_messages_scope").on(t.tenantId,t.communityId,t.channelId,t.id),uniqueIndex("community_messages_client_idx").on(t.authorId,t.clientId),
 foreignKey({columns:[t.tenantId,t.communityId],foreignColumns:[communities.tenantId,communities.id]}).onDelete("cascade"),
 foreignKey({columns:[t.tenantId,t.communityId,t.channelId],foreignColumns:[communityChannels.tenantId,communityChannels.communityId,communityChannels.id]}).onDelete("cascade"),
 foreignKey({columns:[t.tenantId,t.communityId,t.channelId,t.parentId],foreignColumns:[t.tenantId,t.communityId,t.channelId,t.id]}).onDelete("set null"),
 index("community_messages_seq_idx").on(t.channelId,t.seq),index("community_messages_rev_idx").on(t.channelId,t.rev),
 index("community_messages_thread_idx").on(t.parentId,t.seq),index("community_messages_author_idx").on(t.communityId,t.authorId,t.createdAt),
 index("community_messages_purge_idx").on(t.purgeAfter).where(sql`${t.deletedAt} is not null`),
 check("community_message_body",sql`length(trim(${t.body})) between 1 and 2000`),check("community_message_mentions",sql`cardinality(${t.mentionIds}) <= 10`),
 check("community_message_deleted_kind",sql`${t.deletedKind} is null or ${t.deletedKind} in ('author','host')`)]);
export const communityMessageReactions = pgTable("community_message_reactions", {
 tenantId:uuid("tenant_id").notNull(),communityId:uuid("community_id").notNull(),channelId:uuid("channel_id").notNull(),messageId:uuid("message_id").notNull(),
 userId:text("user_id").notNull().references(()=>users.id,{onDelete:"cascade"}),emoji:text("emoji").notNull(),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.messageId,t.userId,t.emoji]}),foreignKey({columns:[t.tenantId,t.communityId],foreignColumns:[communities.tenantId,communities.id]}).onDelete("cascade"),
 foreignKey({columns:[t.tenantId,t.communityId,t.channelId,t.messageId],foreignColumns:[communityMessages.tenantId,communityMessages.communityId,communityMessages.channelId,communityMessages.id]}).onDelete("cascade"),
 check("community_reaction_emoji",sql`${t.emoji} in ('👍','❤️','🙏','😊','🎉','👏','💡','🔥','😮','😢','✅','🙌')`)]);
export const communityChannelReads = pgTable("community_channel_reads", {
 tenantId:uuid("tenant_id").notNull(),communityId:uuid("community_id").notNull(),channelId:uuid("channel_id").notNull(),userId:text("user_id").notNull().references(()=>users.id,{onDelete:"cascade"}),
 lastReadSeq:bigint("last_read_seq",{mode:"number"}).notNull().default(0),mute:text("mute").notNull().default("none"),updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.channelId,t.userId]}),foreignKey({columns:[t.tenantId,t.communityId],foreignColumns:[communities.tenantId,communities.id]}).onDelete("cascade"),
 foreignKey({columns:[t.tenantId,t.communityId,t.channelId],foreignColumns:[communityChannels.tenantId,communityChannels.communityId,communityChannels.id]}).onDelete("cascade"),check("community_channel_mute",sql`${t.mute} in ('none','mentions_only','all')`)]);
export const communityChatPurgeRuns = pgTable("community_chat_purge_runs", {
 id:uuid("id").primaryKey().defaultRandom(),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),kind:text("kind").notNull(),
 deleted:integer("deleted").notNull().default(0),status:text("status").notNull(),failureCode:text("failure_code"),
},t=>[check("community_chat_purge_status",sql`${t.status} in ('ok','failed')`)]);

// C11c private messages. DM evidence survives purging or deleting the original conversation.
export const communityDmConversations = pgTable("community_dm_conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  pairKey: text("pair_key").notNull(),
  origin: text("origin", { enum: ["staff", "member"] }).notNull(),
  startedBy: text("started_by").references(() => users.id, { onDelete: "set null" }),
  staffEngagedBy: text("staff_engaged_by").references(() => users.id, { onDelete: "set null" }),
  staffEngagedAt: timestamp("staff_engaged_at", { withTimezone: true }),
  lastRev: bigint("last_rev", { mode: "bigint" }).notNull().default(sql`0`),
  lastSenderId: text("last_sender_id").references(() => users.id, { onDelete: "set null" }),
  unanswered: integer("unanswered").notNull().default(0),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  unique("community_dm_conversations_scope").on(t.tenantId, t.communityId, t.id),
  unique("community_dm_conversations_pair").on(t.communityId, t.pairKey),
  index("community_dm_conversations_starter_idx").on(t.communityId, t.startedBy, t.createdAt),
  check("community_dm_origin", sql`${t.origin} in ('staff', 'member')`),
  check("community_dm_unanswered", sql`${t.unanswered} between 0 and 3`),
]);

export const communitySupportThreads = pgTable("community_support_threads", {
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  memberId: text("member_id").notNull(),
  conversationId: uuid("conversation_id").notNull(),
  assignedTo: text("assigned_to").references(() => users.id, { onDelete: "set null" }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.memberId] }),
  uniqueIndex("community_support_conversation_idx").on(t.conversationId),
  foreignKey({ name: "community_support_member_fk", columns: [t.tenantId, t.communityId, t.memberId],
    foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
  foreignKey({ name: "community_support_conversation_fk", columns: [t.tenantId, t.communityId, t.conversationId],
    foreignColumns: [communityDmConversations.tenantId, communityDmConversations.communityId, communityDmConversations.id] }).onDelete("cascade"),
]);

export const communityDmParticipants = pgTable("community_dm_participants", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), conversationId: uuid("conversation_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lastReadSeq: bigint("last_read_seq", { mode: "bigint" }).notNull().default(sql`0`),
  stateRev: bigint("state_rev", { mode: "bigint" }).notNull().default(sql`0`),
  muted: boolean("muted").notNull().default(false),
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  leftAt: timestamp("left_at", { withTimezone: true }),
}, t => [
  primaryKey({ columns: [t.conversationId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.communityId, t.conversationId], foreignColumns: [communityDmConversations.tenantId, communityDmConversations.communityId, communityDmConversations.id] }).onDelete("cascade"),
  index("community_dm_participants_user_idx").on(t.userId, t.communityId, t.conversationId),
]);

export const communityDmMessages = pgTable("community_dm_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), conversationId: uuid("conversation_id").notNull(),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  requestHash: text("request_hash").notNull(),
  clientId: uuid("client_id").notNull(),
  body: text("body").notNull(),
  seq: bigint("seq", { mode: "bigint" }).notNull(), rev: bigint("rev", { mode: "bigint" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  editedAt: timestamp("edited_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: text("deleted_by").references(() => users.id, { onDelete: "set null" }),
  purgeAfter: timestamp("purge_after", { withTimezone: true }),
}, t => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.communityId, t.conversationId], foreignColumns: [communityDmConversations.tenantId, communityDmConversations.communityId, communityDmConversations.id] }).onDelete("cascade"),
  uniqueIndex("community_dm_client_idx").on(t.communityId, t.authorId, t.clientId),
  index("community_dm_messages_seq_idx").on(t.conversationId, t.seq),
  index("community_dm_messages_rev_idx").on(t.conversationId, t.rev),
  index("community_dm_messages_author_idx").on(t.communityId, t.authorId, t.createdAt),
  index("community_dm_messages_purge_idx").on(t.purgeAfter).where(sql`${t.purgeAfter} is not null`),
  check("community_dm_message_body", sql`length(trim(${t.body})) between 1 and 2000`),
]);

export const communityDmBlocks = pgTable("community_dm_blocks", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  blockerId: text("blocker_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  blockedId: text("blocked_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.communityId, t.blockerId, t.blockedId] }),
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("community_dm_block_distinct", sql`${t.blockerId} <> ${t.blockedId}`),
]);

export const communityDmReportEvidence = pgTable("community_dm_report_evidence", {
  reportId: uuid("report_id").primaryKey(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), conversationId: uuid("conversation_id").notNull(),
  // Retain original identities for recusal even when an account or conversation is deleted.
  reporterKey: text("reporter_key").notNull(), subjectKey: text("subject_key"),
  reporterName: text("reporter_name"),
  snapshot: jsonb("snapshot").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
}, t => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.communityId, t.reportId], foreignColumns: [communityReports.tenantId, communityReports.communityId, communityReports.id] }).onDelete("cascade"),
  index("community_dm_evidence_expiry_idx").on(t.expiresAt).where(sql`${t.expiresAt} is not null`),
  check("community_dm_evidence_bound", sql`jsonb_array_length(${t.snapshot}) between 1 and 6`),
]);

// 0328: the rule of a repeating event. Its dates are ordinary `events` rows; reached only through the events definers.
export const eventSeries = pgTable("event_series", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  frequency: text("frequency", { enum: ["weekly", "biweekly", "monthly_date", "monthly_weekday"] }).notNull(),
  // The rule counts from `anchorDate`; dates are made up to `madeThrough`; no `untilDate` means it has no end.
  anchorDate: date("anchor_date").notNull(),
  madeThrough: date("made_through").notNull(),
  untilDate: date("until_date"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  check("event_series_frequency", sql`${t.frequency} in ('weekly','biweekly','monthly_date','monthly_weekday')`),
]);

export const events = pgTable("events", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  location: text("location"),
  coverFileId: uuid("cover_file_id").references((): AnyPgColumn => eventFiles.id, { onDelete: "set null" }),
  timeZone: text("time_zone").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  capacity: integer("capacity"),
  waitlistEnabled: boolean("waitlist_enabled").notNull().default(true),
  reminderMinutes: integer("reminder_minutes"),
  status: text("status", { enum: ["draft", "published", "cancelled"] }).notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // 0328: one date of a repeating event. `seriesDate` is the day the rule gave it, which stays when the date itself is moved.
  seriesId: uuid("series_id"),
  seriesDate: date("series_date"),
  // The first series of a repeating event: a split keeps it, so both halves count and list once.
  seriesRoot: uuid("series_root"),
  // Edited on its own, so a change to the series leaves it as it is.
  seriesChanged: boolean("series_changed").notNull().default(false),
  // What the ministry wrote to guests when it cancelled.
  cancelMessage: text("cancel_message"),
  // Set when closing the ministry cancelled it: after an undo the owner may put such an event back.
  cancelledByClosingAt: timestamp("cancelled_by_closing_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.seriesId], foreignColumns: [eventSeries.tenantId, eventSeries.id] }),
  unique("events_series_date").on(t.tenantId, t.seriesId, t.seriesDate),
  index("events_series_root_idx").on(t.tenantId, t.seriesRoot),
  check("event_cancel_message", sql`${t.cancelMessage} is null or char_length(${t.cancelMessage}) <= 500`),
  check("event_series_pair", sql`(${t.seriesId} is null) = (${t.seriesDate} is null)`),
  index("events_tenant_start_idx").on(t.tenantId, t.startsAt, t.id),
  check("event_content", sql`length(btrim(${t.title})) between 1 and 120 and length(${t.description}) <= 4000 and length(${t.timeZone}) between 1 and 100`),
  check("event_location", sql`length(btrim(${t.location})) between 1 and 240 and ${t.location} !~ '[[:cntrl:]]'`),
  check("event_interval", sql`${t.endsAt} > ${t.startsAt}`),
  check("event_capacity", sql`${t.capacity} is null or ${t.capacity} > 0`),
  check("event_reminder_minutes", sql`${t.reminderMinutes} between 1 and 10080`),
  check("event_status", sql`${t.status} in ('draft','published','cancelled') and ${t.version} > 0`),
]);

/** An event the ministry lists on its public page (/l/<handle>, /@handle). Created and read only through the definers of migration 0251; the slug is fixed at first listing. */
export const eventPublicPages = pgTable("event_public_pages", {
  tenantId: uuid("tenant_id").notNull(),
  eventId: uuid("event_id").notNull(),
  slug: text("slug").notNull(),
  listed: boolean("listed").notNull().default(false),
  online: boolean("online").notNull().default(false),
  showLocation: boolean("show_location").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.eventId] }),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("cascade"),
  unique("event_public_pages_slug").on(t.tenantId, t.slug),
  check("event_public_slug", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${t.slug}) <= 80`),
]);

export const eventFiles = pgTable("event_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  eventId: uuid("event_id").notNull(),
  uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
  key: text("key").notNull().unique(),
  kind: text("kind", { enum: ["cover"] }).notNull().default("cover"),
  name: text("name").notNull(),
  mime: text("mime", { enum: ["image/jpeg", "image/png", "image/webp"] }).notNull(),
  size: integer("size").notNull(),
  checksum: text("checksum").notNull(),
  status: text("status", { enum: ["pending", "uploaded", "quarantined", "ready"] }).notNull().default("pending"),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("cascade"),
  index("event_files_parent").on(t.tenantId, t.eventId),
  check("event_file_kind", sql`${t.kind} = 'cover'`),
  check("event_file_mime", sql`${t.mime} in ('image/jpeg','image/png','image/webp')`),
  check("event_file_name", sql`length(btrim(${t.name})) between 1 and 200`),
  check("event_file_size", sql`${t.size} between 1 and 10485760`),
  check("event_file_checksum", sql`${t.checksum} ~ '^[a-f0-9]{64}$'`),
  check("event_file_status", sql`${t.status} in ('pending','uploaded','quarantined','ready')`),
  check("event_file_key", sql`${t.key} = 'workspaces/' || ${t.tenantId}::text || '/events/' || ${t.eventId}::text || '/files/' || ${t.id}::text`),
]);

export const eventJoinLinks = pgTable("event_join_links", {
  tenantId: uuid("tenant_id").notNull(),
  eventId: uuid("event_id").notNull(),
  url: text("url").notNull(),
  windowMinutes: integer("window_minutes").notNull().default(30),
}, (t) => [primaryKey({ columns: [t.tenantId, t.eventId] }),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("cascade"),
  check("event_join_https", sql`length(${t.url}) between 9 and 2048 and ${t.url} ~ '^https://[^/?#@[:space:]]+([/?#]|$)' and ${t.url} !~ '[[:space:]]' and strpos(${t.url},chr(92)) = 0`),
  check("event_join_window", sql`${t.windowMinutes} between 0 and 1440`),
]);

// C14 owns placement. E01 defines the read-side contract, with no placement mutation endpoint.
export const communityEventLinks = pgTable("community_event_links", {
  tenantId: uuid("tenant_id").notNull(),
  eventId: uuid("event_id").notNull(),
  communityId: uuid("community_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.eventId, t.communityId] }),
  unique("community_event_link_id").on(t.tenantId, t.id),
  index("community_event_link_community_idx").on(t.tenantId, t.communityId, t.eventId),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
]);

export const communityEventReplays = pgTable("community_event_replays", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), eventId: uuid("event_id").notNull(),
  url: text("url").notNull(), recap: text("recap").notNull(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.eventId, t.communityId] }),
  foreignKey({ name: "community_event_replay_placement_fk", columns: [t.tenantId, t.eventId, t.communityId],
    foreignColumns: [communityEventLinks.tenantId, communityEventLinks.eventId, communityEventLinks.communityId] }).onDelete("cascade"),
  check("community_event_replay_url", sql`length(${t.url}) between 9 and 2048 and ${t.url} ~ '^https://[^/?#@[:space:]]+([/?#]|$)'
    and ${t.url} !~ '[[:space:]]' and strpos(${t.url},chr(92))=0`),
  check("community_event_replay_recap", sql`length(btrim(${t.recap})) between 1 and 1000`),
]);

export const communityViewPresence = pgTable("community_view_presence", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.userId] }),
  foreignKey({ name: "community_view_presence_membership_fk", columns: [t.tenantId, t.communityId, t.userId],
    foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
  index("community_view_presence_expiry").on(t.tenantId, t.communityId, t.expiresAt),
]);

// Campaign events (founder approval, 26 Nov): an existing ministry event placed in a campaign. The event stays the canonical Events record; this row only
// links the two. No app grant: reads and changes go through public.campaign_events_operate, which checks both campaigns and events access.
export const campaignEventLinks = pgTable("campaign_event_links", {
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  eventId: uuid("event_id").notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.campaignId, t.eventId] }),
  index("campaign_event_links_event_idx").on(t.tenantId, t.eventId),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("cascade"),
]);

/** A published event changed time or place (0321): one unread row per person and series. */
export const eventNotices = pgTable("event_notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  recipientUserId: text("recipient_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  // 0327: a livestream reminder carries the stream and the start it was written for, and no calendar event.
  eventId: uuid("event_id"),
  liveEventId: uuid("live_event_id"),
  liveStartsAt: timestamp("live_starts_at", { withTimezone: true }),
  // What happened to the calendar event: its time or place changed, it was cancelled or put back, or a seat came free on its waiting list.
  // "ministry_closing" is about the ministry, told to its owners and admins, and has no event.
  kind: text("kind", { enum: ["changed", "cancelled", "seat_free", "restored", "ministry_closing"] }).notNull().default("changed"),
  groupKey: uuid("group_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp("read_at", { withTimezone: true }),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.liveEventId], foreignColumns: [communityLiveEvents.tenantId, communityLiveEvents.id] }).onDelete("cascade"),
  check("event_notice_kind", sql`${t.kind} in ('changed', 'cancelled', 'seat_free', 'restored', 'ministry_closing')`),
  check("event_notice_subject", sql`num_nonnulls(${t.eventId}, ${t.liveEventId}) = case when ${t.kind} = 'ministry_closing' then 0 else 1 end and (${t.liveEventId} is null) = (${t.liveStartsAt} is null)`),
  uniqueIndex("event_notice_live_once").on(t.recipientUserId, t.liveEventId, t.liveStartsAt).where(sql`${t.liveEventId} is not null`),
  uniqueIndex("event_notice_unread").on(t.tenantId, t.recipientUserId, t.groupKey).where(sql`${t.readAt} is null`),
  index("event_notice_recipient").on(t.recipientUserId, t.createdAt),
]);

export const eventRsvps = pgTable("event_rsvps", {
  tenantId: uuid("tenant_id").notNull(),
  eventId: uuid("event_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  checkinUserId: uuid("checkin_user_id").notNull().defaultRandom(),
  passId: uuid("pass_id").notNull().defaultRandom(),
  checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
  occurredAt: timestamp("occurred_at", { withTimezone: true }),
  checkedInBy: text("checked_in_by").references(() => users.id, { onDelete: "set null" }),
  checkinUndoneAt: timestamp("checkin_undone_at", { withTimezone: true }),
  checkinMethod: text("checkin_method", { enum: ["tap", "qr"] }),
  checkinVersion: integer("checkin_version").notNull().default(0),
  state: text("state", { enum: ["going", "maybe", "not_going", "waitlisted"] }).notNull(),
  waitlistedAt: timestamp("waitlisted_at", { withTimezone: true }),
  sources: jsonb("sources").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.eventId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("cascade"),
  unique("event_rsvps_checkin_user").on(t.tenantId, t.eventId, t.checkinUserId),
  unique("event_rsvps_pass").on(t.tenantId, t.eventId, t.passId),
  check("event_rsvp_checkin", sql`${t.checkinVersion} >= 0 and
    (${t.checkedInAt} is null) = (${t.checkinMethod} is null) and
    (${t.checkinMethod} is null or ${t.checkinMethod} in ('tap','qr'))`),
  index("event_rsvps_going_idx").on(t.tenantId, t.eventId).where(sql`${t.state} = 'going'`),
  index("event_rsvps_waitlist_idx").on(t.tenantId, t.eventId, t.waitlistedAt, t.userId).where(sql`${t.state} = 'waitlisted'`),
  check("event_rsvp_state", sql`${t.state} in ('going','maybe','not_going','waitlisted') and (${t.state} = 'waitlisted') = (${t.waitlistedAt} is not null) and ${t.version} > 0 and jsonb_typeof(${t.sources}) = 'object'`),
]);

export const eventPassSigningKey = pgTable("event_pass_signing_key", {
  singleton: boolean("singleton").primaryKey().default(true),
  secret: text("secret").notNull().default(sql`gen_random_uuid()::text || gen_random_uuid()::text`),
}, (t) => [check("event_pass_signing_key_singleton", sql`${t.singleton}`)]);

export const eventCheckinActions = pgTable("event_checkin_actions", {
  tenantId: uuid("tenant_id").notNull(),
  eventId: uuid("event_id").notNull(),
  clientActionId: uuid("client_action_id").notNull(),
  userId: text("user_id").notNull(),
  fingerprint: text("fingerprint").notNull(),
  record: jsonb("record").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.eventId, t.clientActionId] }),
  foreignKey({ columns: [t.tenantId, t.eventId, t.userId], foreignColumns: [eventRsvps.tenantId, eventRsvps.eventId, eventRsvps.userId] }).onDelete("cascade"),
  index("event_checkin_actions_rsvp").on(t.tenantId, t.eventId, t.userId),
  index("event_checkin_actions_retention").on(t.createdAt, t.tenantId, t.eventId, t.clientActionId),
]);

export const eventCheckinLimits = pgTable("event_checkin_limits", {
  tenantId: uuid("tenant_id").notNull(),
  eventId: uuid("event_id").notNull(),
  staffId: text("staff_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requests: timestamp("requests", { withTimezone: true }).array().notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.eventId, t.staffId] }),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("cascade"),
]);

export const newsletterSignupForms = pgTable("newsletter_signup_forms", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  listId: uuid("list_id").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  active: boolean("active").notNull().default(false),
  version: integer("version").notNull().default(1),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("newsletter_signup_form_key").on(t.id),
  foreignKey({ columns: [t.tenantId, t.listId], foreignColumns: [newsletterLists.tenantId, newsletterLists.id] }),
  check("newsletter_signup_form_version", sql`${t.version} > 0`),
]);

export const newsletterSignupChallenges = pgTable("newsletter_signup_challenges", {
  tokenHash: text("token_hash").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  formId: uuid("form_id").notNull(),
  contactId: uuid("contact_id"),
  formVersion: integer("form_version").notNull(),
  emailProof: text("email_proof").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.formId], foreignColumns: [newsletterSignupForms.tenantId, newsletterSignupForms.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  index("newsletter_signup_challenges_contact").on(t.tenantId, t.contactId),
  index("newsletter_signup_challenges_expiry").on(t.expiresAt),
  check("newsletter_signup_challenge_hashes", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$' and ${t.emailProof} ~ '^[0-9a-f]{64}$'`),
]);

export const newsletterPreferenceTokens = pgTable("newsletter_preference_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  subscriberId: uuid("subscriber_id").notNull(),
  listId: uuid("list_id"),
  scope: text("scope", { enum: ["list", "all"] }).notNull(),
  emailProof: text("email_proof").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  // HC-DEC5: the suppression fingerprint of the address the link was issued for, so unsubscribe needs no plain address.
  suppressionHash: text("suppression_hash"), suppressionKeyVersion: text("suppression_key_version"),
  // The address the link went to, masked (m•••@example.org), for the confirm page. Filled by a trigger from the issuing transaction.
  emailHint: text("email_hint"),
}, (t) => [
  check("newsletter_preference_token_suppression", sql`(${t.suppressionHash} is null) = (${t.suppressionKeyVersion} is null) and (${t.suppressionHash} is null or ${t.suppressionHash} ~ '^[0-9a-f]{64}$')`),
  foreignKey({ columns: [t.tenantId, t.subscriberId], foreignColumns: [newsletterSubscribers.tenantId, newsletterSubscribers.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.listId, t.subscriberId], foreignColumns: [newsletterSubscriptions.tenantId, newsletterSubscriptions.listId, newsletterSubscriptions.subscriberId] }).onDelete("cascade"),
  index("newsletter_preference_tokens_expiry").on(t.expiresAt),
  check("newsletter_preference_token_scope", sql`(${t.scope} = 'list' and ${t.listId} is not null) or (${t.scope} = 'all' and ${t.listId} is null)`),
  check("newsletter_preference_token_hashes", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$' and ${t.emailProof} ~ '^[0-9a-f]{64}$'`),
]);

export const newsletterIntakeLimits = pgTable("newsletter_intake_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
}, (t) => [
  index("newsletter_intake_limits_expiry").on(t.expiresAt),
  check("newsletter_intake_limit_count", sql`${t.count} > 0`),
]);

// Free standalone catalogue. A course or download is one item; community shelves reference it.
export const catalogItems = pgTable("catalog_items", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  kind: text("kind", { enum: ["course", "download"] }).notNull(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  state: text("state", { enum: ["draft", "published", "archived"] }).notNull().default("draft"),
  visibility: text("visibility", { enum: ["hidden", "unlisted", "listed", "community", "public"] }).notNull().default("hidden"),
  coverFileId: uuid("cover_file_id"),
  priceLabel: text("price_label").notNull().default("Free"),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // 0322: the author the public sees, only while that person has chosen to be shown (workspace_authors).
  authorUserId: text("author_user_id").references(() => users.id, { onDelete: "set null" }),
  // 0130: a course's own names for its levels, sections and lessons ("Module", "Week"). Null is the default label.
  levelLabel: text("level_label"), sectionLabel: text("section_label"), lessonLabel: text("lesson_label"),
  // 0353 (U07-04): a course of the same ministry offered to a learner who finishes this one. Offered only; nobody is enrolled by it.
  nextItemId: uuid("next_item_id"),
}, (t) => [
  // The SQL migration limits SET NULL to next_item_id.
  foreignKey({ name: "catalog_item_next_fk", columns: [t.tenantId, t.nextItemId], foreignColumns: [t.tenantId, t.id] }).onDelete("set null"),
  check("catalog_item_next", sql`${t.nextItemId} is null or (${t.kind} = 'course' and ${t.nextItemId} <> ${t.id})`),
  primaryKey({ columns: [t.tenantId, t.id] }), unique().on(t.tenantId, t.id, t.kind),
  check("catalog_item_labels", sql`(${t.kind} = 'course' or (${t.levelLabel} is null and ${t.sectionLabel} is null and ${t.lessonLabel} is null))
    and (${t.levelLabel} is null or (length(trim(${t.levelLabel})) between 1 and 24 and ${t.levelLabel} = btrim(${t.levelLabel}) and ${t.levelLabel} !~ '[[:cntrl:]]'))
    and (${t.sectionLabel} is null or (length(trim(${t.sectionLabel})) between 1 and 24 and ${t.sectionLabel} = btrim(${t.sectionLabel}) and ${t.sectionLabel} !~ '[[:cntrl:]]'))
    and (${t.lessonLabel} is null or (length(trim(${t.lessonLabel})) between 1 and 24 and ${t.lessonLabel} = btrim(${t.lessonLabel}) and ${t.lessonLabel} !~ '[[:cntrl:]]'))`),
  foreignKey({ columns: [t.tenantId, t.coverFileId], foreignColumns: [files.tenantId, files.id] }),
  check("catalog_item_free_price", sql`${t.priceLabel} = 'Free'`),
  check("catalog_item_kind", sql`${t.kind} in ('course','download')`),
  check("catalog_item_state", sql`${t.state} in ('draft','published','archived')`),
  check("catalog_item_visibility", sql`${t.visibility} in ('hidden','unlisted','listed','community','public')`),
  check("catalog_item_slug", sql`${t.slug} ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'`),
  check("catalog_item_title", sql`length(trim(${t.title})) between 1 and 120`),
  check("catalog_item_summary", sql`length(${t.summary}) <= 2000`),
  check("catalog_item_version", sql`${t.version} > 0`),
]);

// 0130 course structure: optional levels, each holding sections; every lesson sits in a section. Positions run across the whole course, so
// the lesson order is one list (levels, then sections, then lessons) and the learner's order is the lesson position, as before.
export const catalogLevels = pgTable("catalog_levels", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  kind: text("kind").notNull().default("course"),
  position: integer("position").notNull(), title: text("title").notNull().default(""),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.id] }), unique().on(t.tenantId, t.itemId, t.position),
  foreignKey({ columns: [t.tenantId, t.itemId, t.kind], foreignColumns: [catalogItems.tenantId, catalogItems.id, catalogItems.kind] }),
  check("catalog_level_kind", sql`${t.kind} = 'course'`),
  check("catalog_level_position", sql`${t.position} between 0 and 9`),
  check("catalog_level_title", sql`length(${t.title}) <= 120 and ${t.title} = trim(${t.title})`),
]);

export const catalogSections = pgTable("catalog_sections", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  kind: text("kind").notNull().default("course"),
  levelId: uuid("level_id"),
  position: integer("position").notNull(), title: text("title").notNull().default(""),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.id] }), unique().on(t.tenantId, t.itemId, t.position),
  foreignKey({ columns: [t.tenantId, t.itemId, t.kind], foreignColumns: [catalogItems.tenantId, catalogItems.id, catalogItems.kind] }),
  foreignKey({ columns: [t.tenantId, t.itemId, t.levelId], foreignColumns: [catalogLevels.tenantId, catalogLevels.itemId, catalogLevels.id] }),
  check("catalog_section_kind", sql`${t.kind} = 'course'`),
  check("catalog_section_position", sql`${t.position} between 0 and 49`),
  check("catalog_section_title", sql`length(${t.title}) <= 120 and ${t.title} = trim(${t.title})`),
]);

export const catalogLessons = pgTable("catalog_lessons", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  kind: text("kind").notNull().default("course"),
  position: integer("position").notNull(), title: text("title").notNull(),
  durationMinutes: integer("duration_minutes"),
  body: jsonb("body").$type<RichDoc>().notNull(),
  published: boolean("published").notNull(),
  // 0130: the lesson's section, and an optional video stored as an allow-listed provider and its video id only (never a URL or HTML).
  sectionId: uuid("section_id").notNull(),
  videoProvider: text("video_provider", { enum: ["youtube", "vk"] }), videoId: text("video_id"),
  // 0212: optional Scripture (a reference and passage, plain text) and outline (ordered short points) shown on the learner's Overview and Outline tabs.
  scripture: text("scripture"), outline: text("outline").array(),
  // 0403: the author added it as a video lesson, so the builder calls it one before a link is pasted. Learners see a video only where there is a link.
  videoLesson: boolean("video_lesson").notNull().default(false),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.id] }), unique().on(t.tenantId, t.itemId, t.position),
  check("catalog_lesson_scripture", sql`${t.scripture} is null or length(trim(${t.scripture})) between 1 and 2000`),
  check("catalog_lesson_outline", sql`${t.outline} is null or (array_ndims(${t.outline}) = 1 and cardinality(${t.outline}) between 1 and 30
    and array_position(${t.outline}, null) is null and octet_length(array_to_string(${t.outline}, '')) <= 24000)`),
  foreignKey({ columns: [t.tenantId, t.itemId, t.kind], foreignColumns: [catalogItems.tenantId, catalogItems.id, catalogItems.kind] }),
  foreignKey({ columns: [t.tenantId, t.itemId, t.sectionId], foreignColumns: [catalogSections.tenantId, catalogSections.itemId, catalogSections.id] }),
  check("catalog_lesson_video", sql`(${t.videoProvider} is null and ${t.videoId} is null)
    or (${t.videoProvider} = 'youtube' and ${t.videoId} is not null and ${t.videoId} ~ '^[A-Za-z0-9_-]{11}$')
    or (${t.videoProvider} = 'vk' and ${t.videoId} is not null and ${t.videoId} ~ '^-?[0-9]{1,19}_[0-9]{1,19}(_[A-Za-z0-9]{1,32})?$')`),
  check("catalog_lesson_kind", sql`${t.kind} = 'course'`),
  check("catalog_lesson_position", sql`${t.position} between 0 and 49`),
  check("catalog_lesson_duration", sql`${t.durationMinutes} is null or ${t.durationMinutes} between 1 and 1440`),
  check("catalog_lesson_title", sql`length(trim(${t.title})) between 1 and 120`),
  check("catalog_lesson_body", sql`jsonb_typeof(${t.body}) = 'object' and octet_length(${t.body}::text) <= 32000`),
]);

export const catalogLessonAttachments = pgTable("catalog_lesson_attachments", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(),
  lessonId: uuid("lesson_id").notNull(), fileId: uuid("file_id").notNull(), position: integer("position").notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.lessonId, t.fileId] }),
  unique().on(t.tenantId, t.itemId, t.lessonId, t.position),
  foreignKey({ columns: [t.tenantId, t.itemId, t.lessonId], foreignColumns: [catalogLessons.tenantId, catalogLessons.itemId, catalogLessons.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id] }),
  check("catalog_lesson_attachment_position", sql`${t.position} between 0 and 19`),
]);
export const catalogAssetGrants = pgTable("catalog_asset_grants", {
  token: uuid("token").primaryKey(), tenantId: uuid("tenant_id").notNull(),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
});

// 0131 learner progress and private notes, one row per (learner, lesson). Learners write only their own rows, through public.catalog_learner;
// owners and admins see aggregate counts only (public.catalog_progress_summary) and never read notes. A removed lesson takes its rows with it.
export const catalogProgress = pgTable("catalog_progress", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(), lessonId: uuid("lesson_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.lessonId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.itemId, t.lessonId], foreignColumns: [catalogLessons.tenantId, catalogLessons.itemId, catalogLessons.id] }).onDelete("cascade"),
  index("catalog_progress_user_idx").on(t.userId, t.tenantId, t.itemId),
]);

export const catalogNotes = pgTable("catalog_notes", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(), lessonId: uuid("lesson_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.lessonId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.itemId, t.lessonId], foreignColumns: [catalogLessons.tenantId, catalogLessons.itemId, catalogLessons.id] }).onDelete("cascade"),
  index("catalog_notes_user_idx").on(t.userId, t.updatedAt),
  check("catalog_note_body", sql`length(btrim(${t.body})) between 1 and 4000 and translate(${t.body}, E'\\n\\r\\t', '') !~ '[[:cntrl:]]'`),
]);

export const catalogFiles = pgTable("catalog_files", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(), fileId: uuid("file_id").notNull(),
  kind: text("kind").notNull().default("download"),
  position: integer("position").notNull(),
  /** The name shown to people; empty means the file's own. The file in Files keeps its name. */
  title: text("title").notNull().default(""),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.fileId] }), unique().on(t.tenantId, t.itemId, t.position),
  foreignKey({ columns: [t.tenantId, t.itemId, t.kind], foreignColumns: [catalogItems.tenantId, catalogItems.id, catalogItems.kind] }),
  foreignKey({ columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id] }),
  check("catalog_file_kind", sql`${t.kind} = 'download'`),
  check("catalog_file_position", sql`${t.position} between 0 and 19`),
]);

export const catalogEnrolments = pgTable("catalog_enrolments", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set while the person has left the course (0389); cleared when they join again. Progress and notes stay. */
  leftAt: timestamp("left_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.itemId], foreignColumns: [catalogItems.tenantId, catalogItems.id] }),
]);

export const connectCourseSettings = pgTable("connect_course_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId),
  beginnerCourseId: uuid("beginner_course_id"),
  // HC-12: a guest may read the published lessons with only an intake receipt (no account). Off until the ministry switches it on; the
  // founder's decision on receipt-only guest reading (#356) is still open, so the default stays off.
  guestLessons: boolean("guest_lessons").notNull().default(false),
}, (t) => [
  // The SQL migration limits SET NULL to beginner_course_id.
  foreignKey({ name: "connect_course_settings_course_fk", columns: [t.tenantId, t.beginnerCourseId],
    foreignColumns: [catalogItems.tenantId, catalogItems.id] }).onDelete("set null"),
]);

// 0154 product and course landing page ("Sales page"). One row per course or download, public only while the item is published and visible
// (public.catalog_landing). The price is shown only: checkout stays off until the ministry can take payments, and a priced item cannot be
// enrolled through the free flow (catalog_access refuses it).
export const catalogLandings = pgTable("catalog_landings", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  body: jsonb("body").$type<import("../lib/docs").DocContent>(),
  included: text("included").array().notNull().default(sql`ARRAY[]::text[]`),
  aboutHeading: text("about_heading").notNull().default(""),
  aboutBody: text("about_body").notNull().default(""),
  aboutPhotoId: uuid("about_photo_id"),
  // 0391: "Look inside": pictures of the first pages of the product's PDF, chosen by the owner; only these reach visitors.
  sampleFileIds: uuid("sample_file_ids").array().notNull().default(sql`ARRAY[]::uuid[]`),
  // The product file they were made from; once it is no longer the product's, they are not shown.
  sampleSourceId: uuid("sample_source_id"),
  faq: jsonb("faq").$type<{ question: string; answer: string }[]>().notNull().default(sql`'[]'::jsonb`),
  ctaQuote: text("cta_quote").notNull().default(""),
  ctaLabel: text("cta_label").notNull().default(""),
  priceCents: integer("price_cents"), currency: text("currency"),
  saleCents: integer("sale_cents"),
  saleStartsAt: timestamp("sale_starts_at", { withTimezone: true }), saleEndsAt: timestamp("sale_ends_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId] }),
  foreignKey({ columns: [t.tenantId, t.itemId], foreignColumns: [catalogItems.tenantId, catalogItems.id] }).onDelete("cascade"),
  // The SQL migration limits SET NULL to about_photo_id, preserving the ministry key.
  foreignKey({ name: "catalog_landing_about_photo_fk", columns: [t.tenantId, t.aboutPhotoId], foreignColumns: [files.tenantId, files.id] }).onDelete("set null"),
  check("catalog_landing_text", sql`length(${t.subtitle}) <= 160 and length(${t.aboutHeading}) <= 120 and length(${t.aboutBody}) <= 1500
    and length(${t.ctaQuote}) <= 280 and length(${t.ctaLabel}) <= 40 and cardinality(${t.included}) <= 12`),
  check("catalog_landing_lists", sql`jsonb_typeof(${t.faq}) = 'array' and jsonb_array_length(${t.faq}) <= 12
    and (${t.body} is null or (jsonb_typeof(${t.body}) = 'object' and octet_length(${t.body}::text) <= 65536))`),
  check("catalog_landing_price", sql`(${t.priceCents} is null and ${t.currency} is null and ${t.saleCents} is null)
    or (${t.priceCents} between 100 and 10000000 and ${t.currency} in ('USD','EUR','GBP','RON'))`),
  check("catalog_landing_sale", sql`(${t.saleCents} is null and ${t.saleStartsAt} is null and ${t.saleEndsAt} is null)
    or (${t.saleCents} > 0 and ${t.saleCents} < ${t.priceCents} and ${t.saleStartsAt} is not null and ${t.saleEndsAt} > ${t.saleStartsAt})`),
  check("catalog_landing_version", sql`${t.version} > 0`),
]);

// 0154 reviews of a course or download: one per person and item, editable, written only through public.catalog_review_save by someone with an
// active entitlement. Owners and admins can hide one (audited). Account deletion removes the person's reviews (account_delete).
export const catalogReviews = pgTable("catalog_reviews", {
  tenantId: uuid("tenant_id").notNull(), itemId: uuid("item_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  body: text("body").notNull().default(""),
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  hiddenBy: text("hidden_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.itemId], foreignColumns: [catalogItems.tenantId, catalogItems.id] }).onDelete("cascade"),
  index("catalog_reviews_item_idx").on(t.tenantId, t.itemId, t.updatedAt),
  check("catalog_review_rating", sql`${t.rating} between 1 and 5`),
  check("catalog_review_body", sql`length(${t.body}) <= 1000 and translate(${t.body}, E'\\n\\r\\t', '') !~ '[[:cntrl:]]'`),
]);

export const communityProductLinks = pgTable("community_product_links", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), itemId: uuid("item_id").notNull(),
  position: integer("position").notNull().default(0),
  // C13/C16 (0123): the shelf an item sits on (the item's own kind, enforced by the foreign key) and at most one featured item per shelf.
  kind: text("kind", { enum: ["course", "download"] }).notNull(),
  featured: boolean("featured").notNull().default(false),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.itemId] }),
  foreignKey({ columns: [t.tenantId, t.itemId], foreignColumns: [catalogItems.tenantId, catalogItems.id] }),
  foreignKey({ columns: [t.tenantId, t.itemId, t.kind], foreignColumns: [catalogItems.tenantId, catalogItems.id, catalogItems.kind] }),
  uniqueIndex("community_product_featured").on(t.tenantId, t.communityId, t.kind).where(sql`${t.featured}`),
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("community_product_position", sql`${t.position} between 0 and 1000`),
]);

// Voluntary profile data follows the membership's account-deletion cascade.
export const communityMemberProfiles = pgTable("community_member_profiles", {
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull(),
  displayName: text("display_name"),
  bio: text("bio"),
  language: text("language"),
  links: jsonb("links").$type<{label: string; url: string}[]>().notNull().default([]),
  visibility: text("visibility", { enum: ["members", "unlisted", "private"] }).notNull().default("members"),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.communityId, t.userId],
    foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
  check("community_member_profile_display_name", sql`length(btrim(${t.displayName})) between 1 and 100`),
  check("community_member_profile_bio", sql`length(${t.bio}) <= 500`),
  check("community_member_profile_language", sql`length(btrim(${t.language})) between 1 and 80`),
  check("community_member_profile_links", sql`public.community_member_profile_links_valid(${t.links})`),
  check("community_member_profile_visibility", sql`${t.visibility} in ('members','unlisted','private')`),
  check("community_member_profile_version", sql`${t.version} > 0`),
]);

// Social inbox retains routing and Harvest workflow metadata only.
export const socialInboxItems = pgTable("social_inbox_items", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  connectionId: uuid("connection_id").notNull(),
  providerRef: text("provider_ref").notNull(),
  kind: text("kind").$type<"dm" | "comment" | "mention" | "story">().notNull(),
  activityAt: timestamp("activity_at", { withTimezone: true }),
  status: text("status").$type<"open" | "done">().notNull().default("open"),
  assigneeId: text("assignee_id"),
  starred: boolean("starred").notNull().default(false),
  snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
  contactId: uuid("contact_id"),
  // The project (campaign) this conversation belongs to (U03-05).
  campaignId: uuid("campaign_id"),
  version: integer("version").notNull().default(1),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("social_inbox_item_identity").on(t.tenantId, t.connectionId, t.kind, t.providerRef),
  foreignKey({ name: "social_inbox_item_connection_fk", columns: [t.tenantId, t.connectionId], foreignColumns: [socialConnections.tenantId, socialConnections.id] }),
  foreignKey({ name: "social_inbox_item_assignee_fk", columns: [t.tenantId, t.assigneeId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }),
  foreignKey({ name: "social_inbox_item_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ name: "social_inbox_item_campaign_fk", columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  index("social_inbox_item_campaign_idx").on(t.tenantId, t.campaignId).where(sql`${t.campaignId} is not null`),
  index("social_inbox_item_activity_idx").on(t.tenantId, t.activityAt, t.id),
  // CRM inactivity review (0175): a conversation linked to a person is activity for them.
  index("social_inbox_item_contact_idx").on(t.tenantId, t.contactId).where(sql`${t.contactId} is not null`),
  check("social_inbox_item_shape", sql`${t.kind} in ('dm','comment','mention','story') and ${t.status} in ('open','done') and length(${t.providerRef}) between 1 and 200 and ${t.version} > 0`),
]);
export const socialInboxReads = pgTable("social_inbox_reads", {
  tenantId: uuid("tenant_id").notNull(),
  itemId: uuid("item_id").notNull(),
  readerId: text("reader_id").notNull(),
  readThrough: timestamp("read_through", { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.readerId] }),
  foreignKey({ name: "social_inbox_read_item_fk", columns: [t.tenantId, t.itemId], foreignColumns: [socialInboxItems.tenantId, socialInboxItems.id] }).onDelete("cascade"),
  foreignKey({ name: "social_inbox_read_reader_fk", columns: [t.tenantId, t.readerId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
]);
export const socialInboxLabels = pgTable("social_inbox_labels", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  version: integer("version").notNull().default(1),
  archived: boolean("archived").notNull().default(false),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("social_inbox_label_name_idx").on(t.tenantId, sql`lower(${t.name})`).where(sql`not ${t.archived}`),
  check("social_inbox_label_shape", sql`length(trim(${t.name})) between 1 and 80 and ${t.version} > 0`),
]);
export const socialInboxItemLabels = pgTable("social_inbox_item_labels", {
  tenantId: uuid("tenant_id").notNull(),
  itemId: uuid("item_id").notNull(),
  labelId: uuid("label_id").notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.labelId] }),
  foreignKey({ name: "social_inbox_item_label_item_fk", columns: [t.tenantId, t.itemId], foreignColumns: [socialInboxItems.tenantId, socialInboxItems.id] }).onDelete("cascade"),
  foreignKey({ name: "social_inbox_item_label_label_fk", columns: [t.tenantId, t.labelId], foreignColumns: [socialInboxLabels.tenantId, socialInboxLabels.id] }),
]);
export const socialInboxNotes = pgTable("social_inbox_notes", {
  tenantId: uuid("tenant_id").notNull(),
  itemId: uuid("item_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  authorId: text("author_id").notNull().references(() => users.id),
  note: text("note").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId, t.id] }),
  foreignKey({ name: "social_inbox_note_item_fk", columns: [t.tenantId, t.itemId], foreignColumns: [socialInboxItems.tenantId, socialInboxItems.id] }).onDelete("cascade"),
  check("social_inbox_note_shape", sql`length(trim(${t.note})) between 1 and 5000 and ${t.version} > 0`),
]);
export const socialInboxSavedReplies = pgTable("social_inbox_saved_replies", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  template: text("template").notNull(),
  version: integer("version").notNull().default(1),
  archived: boolean("archived").notNull().default(false),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  check("social_inbox_saved_reply_shape", sql`length(trim(${t.name})) between 1 and 80 and length(trim(${t.template})) between 1 and 5000 and ${t.version} > 0`),
]);
export const socialInboxHours = pgTable("social_inbox_hours", {
  tenantId: uuid("tenant_id").notNull(),
  connectionId: uuid("connection_id").notNull(),
  timezone: text("timezone").notNull(),
  hours: jsonb("hours").$type<{ day: number; start: string; end: string }[]>().notNull(),
  awayTemplate: text("away_template"),
  version: integer("version").notNull().default(1),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.connectionId] }),
  foreignKey({ name: "social_inbox_hours_connection_fk", columns: [t.tenantId, t.connectionId], foreignColumns: [socialConnections.tenantId, socialConnections.id] }),
  check("social_inbox_hours_shape", sql`length(${t.timezone}) between 1 and 80 and jsonb_typeof(${t.hours}) = 'array' and jsonb_array_length(${t.hours}) <= 28 and length(${t.hours}::text) <= 2400 and (${t.awayTemplate} is null or length(${t.awayTemplate}) between 1 and 5000) and ${t.version} > 0`),
]);
export const socialInboxReplies = pgTable("social_inbox_replies", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull(),
  itemId: uuid("item_id").notNull(),
  actorId: text("actor_id").notNull().references(() => users.id),
  connectionVersion: integer("connection_version").notNull(),
  mode: text("mode").$type<"message" | "comment" | "private" | "mention">().notNull(),
  fingerprint: text("fingerprint").notNull(),
  targetRef: text("target_ref"),
  fileId: uuid("file_id"),
  state: text("state").$type<"queued" | "leased" | "dispatching" | "unknown" | "confirmed" | "failed" | "cancelled">().notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  reconcileAttempts: integer("reconcile_attempts").notNull().default(0),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  nextAt: timestamp("next_at", { withTimezone: true }).notNull().defaultNow(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  leaseId: uuid("lease_id"),
  providerDeliveryRef: text("provider_delivery_ref"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  version: integer("version").notNull().default(1),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "social_inbox_reply_item_fk", columns: [t.tenantId, t.itemId], foreignColumns: [socialInboxItems.tenantId, socialInboxItems.id] }),
  foreignKey({ name: "social_inbox_reply_file_fk", columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id] }),
  uniqueIndex("social_inbox_private_reply_once").on(t.tenantId, t.itemId, t.targetRef)
    .where(sql`${t.mode} = 'private' and ${t.state} in ('queued','leased','dispatching','unknown','confirmed')`),
  index("social_inbox_reply_due_idx").on(t.state, t.nextAt, t.id),
  check("social_inbox_reply_shape", sql`${t.mode} in ('message','comment','private','mention') and ${t.state} in ('queued','leased','dispatching','unknown','confirmed','failed','cancelled') and ${t.fingerprint} ~ '^[a-zA-Z0-9_.:-]{1,100}:[a-f0-9]{64}$' and ${t.attempts} between 0 and 3 and ${t.reconcileAttempts} between 0 and 3 and ${t.version} > 0 and ((${t.leaseId} is null) = (${t.leaseUntil} is null)) and ((${t.attempts} = 0) = (${t.firstAttemptAt} is null)) and ((${t.state} = 'confirmed') = (${t.providerDeliveryRef} is not null)) and (${t.targetRef} is null or length(${t.targetRef}) between 1 and 200) and (${t.providerDeliveryRef} is null or length(${t.providerDeliveryRef}) between 1 and 200)`),
]);

// Only item IDs already encountered in an expiring, per-reader aggregate scan.
export const socialInboxScanItems = pgTable("social_inbox_scan_items", {
  tenantId: uuid("tenant_id").notNull(),
  readerId: text("reader_id").notNull(),
  scanId: uuid("scan_id").notNull(),
  itemId: uuid("item_id").notNull(),
  firstPage: integer("first_page").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.readerId, t.scanId, t.itemId] }),
  foreignKey({ name: "social_inbox_scan_reader_fk", columns: [t.tenantId, t.readerId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  foreignKey({ name: "social_inbox_scan_item_fk", columns: [t.tenantId, t.itemId], foreignColumns: [socialInboxItems.tenantId, socialInboxItems.id] }).onDelete("cascade"),
  index("social_inbox_scan_expiry_idx").on(t.tenantId, t.readerId, t.expiresAt),
  check("social_inbox_scan_page", sql`${t.firstPage} >= 0`),
]);

export const socialPostMediaGrants = pgTable("social_post_media_grants", {
  tenantId: uuid("tenant_id").notNull(),
  postId: uuid("post_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  claimId: uuid("claim_id").notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.postId] }),
  uniqueIndex("social_post_media_grant_id_idx").on(t.id),
  foreignKey({ name: "social_post_media_grant_delivery_fk", columns: [t.tenantId, t.postId], foreignColumns: [socialPosts.tenantId, socialPosts.id] }).onDelete("cascade"),
]);

export const socialAutoDmRules = pgTable("social_auto_dm_rules", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  connectionId: uuid("connection_id").notNull(), postId: uuid("post_id"),
  rule: jsonb("rule").$type<AutoDmRule>().notNull(),
  enabled: boolean("enabled").notNull().default(false), version: integer("version").notNull().default(1),
  enabledBy: text("enabled_by"), enabledAt: timestamp("enabled_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("social_auto_dm_rule_connection_key").on(t.tenantId, t.connectionId, t.id),
  foreignKey({ columns: [t.tenantId, t.connectionId], foreignColumns: [socialConnections.tenantId, socialConnections.id] }),
  foreignKey({ columns: [t.tenantId, t.postId], foreignColumns: [socialPosts.tenantId, socialPosts.id] }),
  index("social_auto_dm_active_idx").on(t.tenantId,t.connectionId).where(sql`${t.enabled}`),
  check("social_auto_dm_rule_shape", sql`${t.version} > 0 and jsonb_typeof(${t.rule}) = 'object' and octet_length(${t.rule}::text) <= 24000 and (${t.enabled} = (${t.enabledBy} is not null and ${t.enabledAt} is not null))`),
  check("social_auto_dm_rule_limits", sql`case when jsonb_typeof(${t.rule}->'cooldownMinutes') = 'number' and ${t.rule}->>'cooldownMinutes' ~ '^[0-9]{1,6}$' then (${t.rule}->>'cooldownMinutes')::integer between 1 and 43200 else false end and case when jsonb_typeof(${t.rule}->'recipientDaily') = 'number' and ${t.rule}->>'recipientDaily' ~ '^[0-9]{1,6}$' then (${t.rule}->>'recipientDaily')::integer between 1 and 5 else false end and case when jsonb_typeof(${t.rule}->'ruleDaily') = 'number' and ${t.rule}->>'ruleDaily' ~ '^[0-9]{1,6}$' then (${t.rule}->>'ruleDaily')::integer between 1 and 500 else false end`),
]);

export const socialAutoDmJobs = pgTable("social_auto_dm_jobs", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(),
  connectionId: uuid("connection_id").notNull(), ruleId: uuid("rule_id").notNull(), ruleVersion: integer("rule_version").notNull(),
  eventId: uuid("event_id").notNull(), step: text("step").$type<"primary" | "public" | "followup">().notNull().default("primary"),
  recipientKey: text("recipient_key"), requestHash: text("request_hash"), prefix: text("prefix").$type<"rule" | "away">(),
  policyVersion: integer("policy_version"),
  state: text("state").notNull().default("queued"), reason: text("reason"),
  attempts: integer("attempts").notNull().default(0), leasedUntil: timestamp("leased_until", { withTimezone: true }),
  lease: uuid("lease"),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  nextAt: timestamp("next_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  deliveryRef: text("delivery_ref"),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "social_auto_dm_job_rule_fk", columns: [t.tenantId, t.connectionId, t.ruleId], foreignColumns: [socialAutoDmRules.tenantId, socialAutoDmRules.connectionId, socialAutoDmRules.id] }),
  foreignKey({ name: "social_auto_dm_job_event_fk", columns: [t.tenantId, t.eventId], foreignColumns: [socialWebhookEvents.tenantId,socialWebhookEvents.id] }),
  uniqueIndex("social_auto_dm_job_event_idx").on(t.tenantId,t.connectionId,t.ruleId,t.ruleVersion,t.eventId,t.step),
  index("social_auto_dm_due_idx").on(t.state,t.nextAt),
  index("social_auto_dm_activity_idx").on(t.tenantId,t.ruleId,t.createdAt),
  check("social_auto_dm_job_shape", sql`${t.state} in ('queued','leased','dispatching','unknown','sent','skipped','handed_off','cancelled') and
    ${t.step} in ('primary','public','followup') and ${t.attempts} between 0 and 3 and ${t.ruleVersion} > 0 and
    (${t.reason} is null or ${t.reason} in ('cooldown','limit','outside_hours','ineligible','suppressed','provider_error')) and
    (${t.recipientKey} is null or ${t.recipientKey} ~ '^[0-9a-f]{64}$') and
    (${t.requestHash} is null or ${t.requestHash} ~ '^[0-9a-f]{64}$') and
    (${t.prefix} is null or ${t.prefix} in ('rule','away')) and
    (${t.deliveryRef} is null or length(${t.deliveryRef}) between 1 and 200) and
    ((${t.lease} is null) = (${t.leasedUntil} is null))`),
]);

export const socialAutoDmOptOuts = pgTable("social_auto_dm_opt_outs", {
  tenantId: uuid("tenant_id").notNull(),
  connectionId: uuid("connection_id").notNull(),
  recipientHash: text("recipient_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: "social_auto_dm_opt_outs_pk", columns: [t.tenantId, t.connectionId, t.recipientHash] }),
  foreignKey({ name: "social_auto_dm_opt_outs_connection_fk", columns: [t.tenantId, t.connectionId], foreignColumns: [socialConnections.tenantId, socialConnections.id] }).onDelete("cascade"),
  check("social_auto_dm_opt_out_hash_shape", sql`${t.recipientHash} ~ '^[0-9a-f]{64}$'`),
]);

const numericAnalytics = (column: AnyPgColumn, fields: readonly string[]) =>
  sql`jsonb_typeof(${column}) = 'object' AND ${column} - array[${sql.raw(fields.map(field => "'" + field + "'").join(","))}] = '{}'::jsonb
    AND NOT jsonb_path_exists(${column}, '$.keyvalue() ? (@.value.type() != "number")')`;

export const socialAnalyticsPosts = pgTable("social_analytics_posts", {
  tenantId: uuid("tenant_id").notNull(), connectionId: uuid("connection_id").notNull(),
  providerRef: text("provider_ref").notNull(), plannerPostId: uuid("planner_post_id"),
  day: date("day").notNull(), capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  metrics: jsonb("metrics").$type<Metrics<PostMetric>>().notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId,t.connectionId,t.providerRef,t.day] }),
  foreignKey({ name: "social_analytics_posts_connection_fk", columns:[t.tenantId,t.connectionId], foreignColumns:[socialConnections.tenantId,socialConnections.id] }),
  foreignKey({ name: "social_analytics_posts_planner_fk", columns:[t.tenantId,t.connectionId,t.plannerPostId], foreignColumns:[socialPosts.tenantId,socialPosts.connectionId,socialPosts.id] }),
  index("social_analytics_post_day_idx").on(t.day,t.tenantId),
  index("social_analytics_post_planner_idx").on(t.tenantId,t.plannerPostId,t.day),
  check("social_analytics_post_shape", sql`length(${t.providerRef}) between 1 and 200 and ${t.publishedAt} <= ${t.capturedAt} and ${t.day} = (${t.capturedAt} at time zone 'UTC')::date and ${numericAnalytics(t.metrics, postMetrics)}`),
]);

export const socialAnalyticsAccounts = pgTable("social_analytics_accounts", {
  tenantId: uuid("tenant_id").notNull(), connectionId: uuid("connection_id").notNull(), day: date("day").notNull(),
  capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(),
  metrics: jsonb("metrics").$type<Metrics<AccountMetric>>().notNull(),
}, (t) => [
  primaryKey({ columns:[t.tenantId,t.connectionId,t.day] }),
  foreignKey({ name:"social_analytics_accounts_connection_fk", columns:[t.tenantId,t.connectionId], foreignColumns:[socialConnections.tenantId,socialConnections.id] }),
  index("social_analytics_account_day_idx").on(t.day,t.tenantId),
  check("social_analytics_account_shape", sql`${numericAnalytics(t.metrics, accountMetrics)}`),
]);

export const socialAnalyticsTimes = pgTable("social_analytics_times", {
  tenantId: uuid("tenant_id").notNull(), connectionId: uuid("connection_id").notNull(), day: date("day").notNull(),
  weekday: integer("weekday").notNull(), hour: integer("hour").notNull(),
  engagement: doublePrecision("engagement").notNull(), samples: integer("samples").notNull(),
}, (t) => [
  primaryKey({ columns:[t.tenantId,t.connectionId,t.day,t.weekday,t.hour] }),
  foreignKey({ name:"social_analytics_times_account_fk", columns:[t.tenantId,t.connectionId,t.day],
    foreignColumns:[socialAnalyticsAccounts.tenantId,socialAnalyticsAccounts.connectionId,socialAnalyticsAccounts.day] }).onDelete("cascade"),
  check("social_analytics_time_shape", sql`${t.weekday} between 0 and 6 and ${t.hour} between 0 and 23 and ${t.samples} > 0 and ${t.engagement} between 0 and 9007199254740991`),
]);

export const socialAnalyticsRefresh = pgTable("social_analytics_refresh", {
  tenantId: uuid("tenant_id").notNull(), connectionId: uuid("connection_id").notNull(),
  state: text("state").$type<AnalyticsStatus>().notNull().default("pending"),
  checkedAt: timestamp("checked_at", { withTimezone: true }), refreshedAt: timestamp("refreshed_at", { withTimezone: true }),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull().defaultNow(),
  lease: uuid("lease"), leasedUntil: timestamp("leased_until", { withTimezone: true }),
  failures: integer("failures").notNull().default(0),
  page: integer("page").notNull().default(1),
}, (t) => [
  primaryKey({ columns:[t.tenantId,t.connectionId] }),
  foreignKey({ name:"social_analytics_refresh_connection_fk", columns:[t.tenantId,t.connectionId], foreignColumns:[socialConnections.tenantId,socialConnections.id] }),
  index("social_analytics_refresh_due_idx").on(t.dueAt),
  check("social_analytics_refresh_shape", sql`${t.state} in ('pending','ready','partial','delayed','expired','unavailable') and ${t.failures} between 0 and 20 and ${t.page} between 1 and 10000 and ((${t.lease} is null) = (${t.leasedUntil} is null))`),
]);

// Newsletter authored material lives in revisions, independently of delivery evidence.
export const newsletterConnections = pgTable("newsletter_connections", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  domain: text("domain").notNull(),
  records: jsonb("records").$type<import("../server/newsletter-campaigns/port").DomainRecord[]>().notNull(),
  ownership: boolean("ownership").notNull().default(false),
  spf: boolean("spf").notNull().default(false),
  dkim: boolean("dkim").notNull().default(false),
  bounce: boolean("bounce").notNull().default(false),
  dmarc: boolean("dmarc").notNull().default(false),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  provider: text("provider", { enum: ["synthetic", "ses"] }).notNull().default("synthetic"),
  sesIdentityArn: text("ses_identity_arn"),
  mailFromDomain: text("mail_from_domain"),
  dkimTokens: jsonb("dkim_tokens").$type<string[] | null>(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revocationReason: text("revocation_reason"),
  lastErrorCode: text("last_error_code"),
  sendingStatus: text("sending_status", { enum: ["active", "paused", "suspended"] }).notNull().default("active"),
}, t => [primaryKey({ columns: [t.tenantId, t.id] }), unique().on(t.tenantId, t.domain),
  uniqueIndex("newsletter_verified_domain").on(t.domain).where(sql`${t.ownership} and ${t.spf} and ${t.dkim} and ${t.bounce} and ${t.dmarc}`),
  check("newsletter_connections_provider_check", sql`${t.provider} in ('synthetic','ses')`),
  check("newsletter_connections_sending_status_check", sql`${t.sendingStatus} in ('active','paused','suspended')`)]);

export const newsletterSesTenants = pgTable("newsletter_ses_tenants", {
  tenantId: uuid("tenant_id").primaryKey().notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  sesTenantName: text("ses_tenant_name").notNull(),
  sesTenantId: text("ses_tenant_id"),
  configurationSetName: text("configuration_set_name").notNull(),
  enforcementLevel: text("enforcement_level", { enum: ["standard", "strict", "none"] }).notNull().default("standard"),
  tenantSuppressionEnabled: boolean("tenant_suppression_enabled").notNull().default(true),
  sendingStatus: text("sending_status", { enum: ["active", "paused", "suspended"] }).notNull().default("active"),
  suspendedReason: text("suspended_reason"),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
}, t => [
  unique("newsletter_ses_tenants_ses_tenant_name_unique").on(t.sesTenantName),
  unique("newsletter_ses_tenants_configuration_set_name_unique").on(t.configurationSetName),
  check("newsletter_ses_tenants_enforcement_level_check", sql`${t.enforcementLevel} in ('standard','strict','none')`),
  check("newsletter_ses_tenants_sending_status_check", sql`${t.sendingStatus} in ('active','paused','suspended')`),
]);

export const newsletterSenderRateLimits = pgTable("newsletter_sender_rate_limits", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  action: text("action").notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull().default(0),
}, t => [
  primaryKey({ columns: [t.tenantId, t.action, t.windowStart] }),
  check("newsletter_sender_rate_limits_count_check", sql`${t.count} >= 0`),
]);

export const newsletterIdentities = pgTable("newsletter_identities", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  connectionId: uuid("connection_id"),
  address: text("address").notNull(),
  purpose: text("purpose", { enum: ["sender", "reply-to"] }).notNull().default("sender"),
  ownershipVerified: boolean("ownership_verified").notNull().default(false),
  confirmationDigest: text("confirmation_digest"),
  confirmationExpiresAt: timestamp("confirmation_expires_at", { withTimezone: true }),
  enabled: boolean("enabled").notNull().default(true),
  displayName: text("display_name"),
  version: integer("version").notNull().default(1),
}, t => [primaryKey({ columns: [t.tenantId, t.id] }), unique().on(t.tenantId, t.address, t.purpose),
  check("newsletter_identity_display_name", sql`${t.displayName} is null or (char_length(${t.displayName}) between 1 and 80 and ${t.displayName} !~ '[<>"@[:cntrl:]]')`),
  check("newsletter_identity_purpose", sql`(${t.purpose}='sender' and ${t.connectionId} is not null)
    or (${t.purpose}='reply-to' and ${t.connectionId} is null)`),
  foreignKey({ columns: [t.tenantId, t.connectionId], foreignColumns: [newsletterConnections.tenantId, newsletterConnections.id] })]);

export const newsletterTemplates = pgTable("newsletter_templates", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  version: integer("version").notNull().default(1),
  archived: boolean("archived").notNull().default(false),
}, t => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const newsletterTemplateRevisions = pgTable("newsletter_template_revisions", {
  tenantId: uuid("tenant_id").notNull(),
  templateId: uuid("template_id").notNull(),
  version: integer("version").notNull(),
  content: jsonb("content").$type<import("../lib/newsletter-content").NewsletterContent>().notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.templateId, t.version] }),
  foreignKey({ columns: [t.tenantId, t.templateId], foreignColumns: [newsletterTemplates.tenantId, newsletterTemplates.id] })]);

export const newsletterCampaignStates = ["draft", "reviewed", "scheduled", "sending", "sent", "partial", "failed", "cancelled"] as const;
export const newsletterCampaigns = pgTable("newsletter_campaigns", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  revision: integer("revision").notNull().default(1),
  state: text("state", { enum: newsletterCampaignStates }).notNull().default("draft"),
  reviewDigest: text("review_digest"),
  reviewExpiresAt: timestamp("review_expires_at", { withTimezone: true }),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  timezone: text("timezone"),
  frozenAt: timestamp("frozen_at", { withTimezone: true }),
  senderVersion: integer("sender_version"),
  replyVersion: integer("reply_version"),
  senderDomainVersion: integer("sender_domain_version"),
}, t => [primaryKey({ columns: [t.tenantId, t.id] }),
  index("newsletter_campaign_due_idx").on(t.state, t.scheduledAt),
  check("newsletter_campaign_state", sql`${t.state} in ('draft','reviewed','scheduled','sending','sent','partial','failed','cancelled')`)]);

export const newsletterCampaignRevisions = pgTable("newsletter_campaign_revisions", {
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  revision: integer("revision").notNull(),
  subject: text("subject").notNull(),
  preheader: text("preheader"),
  senderId: uuid("sender_id"),
  replyToId: uuid("reply_to_id"),
  content: jsonb("content").$type<import("../lib/newsletter-content").NewsletterContent>().notNull(),
  plainText: text("plain_text").notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.campaignId, t.revision] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [newsletterCampaigns.tenantId, newsletterCampaigns.id] }),
  foreignKey({ name: "newsletter_revision_sender_fk", columns: [t.tenantId, t.senderId], foreignColumns: [newsletterIdentities.tenantId, newsletterIdentities.id] }),
  foreignKey({ name: "newsletter_revision_reply_fk", columns: [t.tenantId, t.replyToId], foreignColumns: [newsletterIdentities.tenantId, newsletterIdentities.id] }),
  check("newsletter_subject_length", sql`length(${t.subject}) between 1 and 150`),
  check("newsletter_preheader_length", sql`length(${t.preheader}) <= 200`)]);

export const newsletterCampaignLists = pgTable("newsletter_campaign_lists", {
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  revision: integer("revision").notNull(),
  listId: uuid("list_id").notNull(),
  listVersion: integer("list_version").notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.campaignId, t.revision, t.listId] }),
  foreignKey({ name: "newsletter_campaign_list_revision_fk", columns: [t.tenantId, t.campaignId, t.revision], foreignColumns: [newsletterCampaignRevisions.tenantId, newsletterCampaignRevisions.campaignId, newsletterCampaignRevisions.revision] }),
  foreignKey({ columns: [t.tenantId, t.listId], foreignColumns: [newsletterLists.tenantId, newsletterLists.id] })]);

export const newsletterCampaignSegments = pgTable("newsletter_campaign_segments", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(),
  revision: integer("revision").notNull(),
  segmentId: uuid("segment_id"),
  segmentVersion: integer("segment_version").notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "newsletter_campaign_segment_revision_fk", columns: [t.tenantId, t.campaignId, t.revision], foreignColumns: [newsletterCampaignRevisions.tenantId, newsletterCampaignRevisions.campaignId, newsletterCampaignRevisions.revision] }),
  foreignKey({ name: "newsletter_campaign_segment_fk", columns: [t.tenantId, t.segmentId], foreignColumns: [newsletterSegments.tenantId, newsletterSegments.id] }).onDelete("set null")]);

export const newsletterSkipReasons = ["global_suppressed", "list_suppressed", "not_subscribed", "consent_missing", "consent_withdrawn", "person_unavailable", "address_unavailable", "eligibility_changed", "review_invalidated", "cancelled"] as const;
export const newsletterDeliveries = pgTable("newsletter_deliveries", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(), // immutable provider-echoed delivery correlation
  campaignId: uuid("campaign_id").notNull(),
  revision: integer("revision").notNull(),
  subscriberId: uuid("subscriber_id"),
  suppressionSubscriberId: uuid("suppression_subscriber_id"),
  listId: uuid("list_id"),
  subscriptionVersion: integer("subscription_version"),
  addressBinding: text("address_binding"),
  state: text("state", { enum: ["queued", "unknown", "operator_review", "accepted", "failed", "skipped"] }).notNull(),
  skipReason: text("skip_reason", { enum: newsletterSkipReasons }),
  selectedAt: timestamp("selected_at", { withTimezone: true }).notNull().defaultNow(),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }),
  nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
  lease: uuid("lease"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  bouncedAt: timestamp("bounced_at", { withTimezone: true }),
  complainedAt: timestamp("complained_at", { withTimezone: true }),
  unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
  providerRef: text("provider_ref"),
  attemptedAddressHash: text("attempted_address_hash"),
  attemptedKeyVersion: text("attempted_key_version"),
  operatorReviewAt: timestamp("operator_review_at", { withTimezone: true }),
}, t => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("newsletter_delivery_subscriber_unique").on(t.tenantId, t.campaignId, t.revision, t.subscriberId),
  unique("newsletter_delivery_reference_unique").on(t.providerRef),
  unique("newsletter_delivery_correlation_unique").on(t.id),
  check("newsletter_attempted_hash_pair", sql`(${t.attemptedAddressHash} is null) = (${t.attemptedKeyVersion} is null)`),
  index("newsletter_unknown_age_idx").on(t.attemptedAt, t.id).where(sql`${t.state} = 'unknown'`),
  index("newsletter_delivery_retention_idx").on(t.selectedAt, t.id),
  index("newsletter_delivery_due_idx").on(t.state, t.nextCheckAt, t.leaseUntil),
  foreignKey({ name: "newsletter_delivery_revision_fk", columns: [t.tenantId, t.campaignId, t.revision], foreignColumns: [newsletterCampaignRevisions.tenantId, newsletterCampaignRevisions.campaignId, newsletterCampaignRevisions.revision] }),
  foreignKey({ name: "newsletter_delivery_subscriber_fk", columns: [t.tenantId, t.subscriberId], foreignColumns: [newsletterSubscribers.tenantId, newsletterSubscribers.id] }).onDelete("set null"),
  foreignKey({ name: "newsletter_delivery_suppression_fk", columns: [t.tenantId, t.suppressionSubscriberId], foreignColumns: [newsletterSubscribers.tenantId, newsletterSubscribers.id] }).onDelete("set null"),
  foreignKey({ name: "newsletter_delivery_list_fk", columns: [t.tenantId, t.listId], foreignColumns: [newsletterLists.tenantId, newsletterLists.id] }),
  check("newsletter_delivery_state", sql`${t.state} in ('queued','unknown','operator_review','accepted','failed','skipped')`),
  check("newsletter_delivery_reason", sql`(${t.state} = 'skipped') = (${t.skipReason} is not null) and (${t.skipReason} is null or ${t.skipReason} in ('global_suppressed','list_suppressed','not_subscribed','consent_missing','consent_withdrawn','person_unavailable','address_unavailable','eligibility_changed','review_invalidated','cancelled'))`),
]);


// Only anonymous counts are carried forward when individual delivery evidence expires.
export const newsletterArchivedCounts = pgTable("newsletter_archived_counts", {
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  day: date("day").notNull(),
  metric: text("metric").notNull(),
  count: bigint("count", { mode: "number" }).notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.campaignId, t.day, t.metric] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [newsletterCampaigns.tenantId, newsletterCampaigns.id] })]);

// A one-transaction token that only newsletter_snapshot_audience writes and deletes; the worker-only `workspaces` read policy requires it, so a
// session that sets the scan flag by hand opens nothing.
export const newsletterGrowthScans = pgTable("newsletter_growth_scans", {
  token: uuid("token").primaryKey(),
  xact: text("xact").notNull(),
});

// One row per ministry per UTC day: audience counts only (no person ids), written by the newsletter worker for the growth chart.
export const newsletterAudienceSnapshots = pgTable("newsletter_audience_snapshots", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  day: date("day").notNull(),
  subscribed: integer("subscribed").notNull(),
  unsubscribed: integer("unsubscribed").notNull(),
  suppressed: integer("suppressed").notNull(),
  takenAt: timestamp("taken_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.tenantId, t.day] }),
  check("newsletter_audience_snapshot_counts", sql`${t.subscribed} >= 0 and ${t.unsubscribed} >= 0 and ${t.suppressed} >= 0`)]);

/** Per-ministry newsletter settings. Link-click counting is off until the owner turns it on; `click_tracking_since` is set by the database when it is turned on. */
export const newsletterSettings = pgTable("newsletter_settings", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  clickTracking: boolean("click_tracking").notNull().default(false),
  clickTrackingSince: timestamp("click_tracking_since", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.tenantId] }),
  check("newsletter_settings_click_since", sql`${t.clickTracking} = (${t.clickTrackingSince} is not null)`)]);

/** The content links of a frozen revision, by position, written by the delivery worker when clicks are counted. The redirect reads the URL from here, never from the link. */
export const newsletterClickLinks = pgTable("newsletter_click_links", {
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  revision: integer("revision").notNull(),
  linkIndex: integer("link_index").notNull(),
  url: text("url").notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.campaignId, t.revision, t.linkIndex] }),
  unique("newsletter_click_link_url").on(t.tenantId, t.campaignId, t.revision, t.url),
  foreignKey({ name: "newsletter_click_link_revision_fk", columns: [t.tenantId, t.campaignId, t.revision], foreignColumns: [newsletterCampaignRevisions.tenantId, newsletterCampaignRevisions.campaignId, newsletterCampaignRevisions.revision] }),
  check("newsletter_click_link_shape", sql`${t.linkIndex} between 0 and 199 and ${t.url} ~ '^https://' and char_length(${t.url}) <= 2000`)]);

// One row per delivery and link for at most 90 days (no address, IP, user agent or device), then only anonymous campaign/day/link counts remain.
export const newsletterClicks = pgTable("newsletter_clicks", {
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  revision: integer("revision").notNull(),
  deliveryId: uuid("delivery_id").notNull(),
  linkIndex: integer("link_index").notNull(),
  clickedAt: timestamp("clicked_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.tenantId, t.deliveryId, t.linkIndex] }),
  index("newsletter_click_retention_idx").on(t.clickedAt),
  index("newsletter_click_campaign_idx").on(t.tenantId, t.campaignId, t.clickedAt),
  foreignKey({ name: "newsletter_click_link_fk", columns: [t.tenantId, t.campaignId, t.revision, t.linkIndex], foreignColumns: [newsletterClickLinks.tenantId, newsletterClickLinks.campaignId, newsletterClickLinks.revision, newsletterClickLinks.linkIndex] })]);

export const newsletterClickCounts = pgTable("newsletter_click_counts", {
  tenantId: uuid("tenant_id").notNull(),
  campaignId: uuid("campaign_id").notNull(),
  revision: integer("revision").notNull(),
  day: date("day").notNull(),
  linkIndex: integer("link_index").notNull(),
  count: bigint("count", { mode: "number" }).notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.campaignId, t.revision, t.day, t.linkIndex] }),
  foreignKey({ name: "newsletter_click_count_link_fk", columns: [t.tenantId, t.campaignId, t.revision, t.linkIndex], foreignColumns: [newsletterClickLinks.tenantId, newsletterClickLinks.campaignId, newsletterClickLinks.revision, newsletterClickLinks.linkIndex] }),
  check("newsletter_click_count_positive", sql`${t.count} > 0`)]);

export const newsletterSuppressions = pgTable("newsletter_suppressions", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  // The nil UUID denotes a ministry-wide block. Any other scope is a newsletter list.
  scope: uuid("scope").notNull(),
  addressHash: text("address_hash").notNull(),
  keyVersion: text("key_version").notNull(),
  reason: text("reason").notNull(),
  blockedAt: timestamp("blocked_at", { withTimezone: true }).notNull(),
}, t => [primaryKey({ columns: [t.tenantId, t.keyVersion, t.scope, t.addressHash, t.reason] }),
  check("newsletter_suppression_reason", sql`${t.reason} in ('unsubscribe','hard_bounce','complaint')`)]);

export const newsletterRetentionRuns = pgTable("newsletter_retention_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
  purged: integer("purged").notNull(),
});

export const newsletterCallbackReceipts = pgTable("newsletter_callback_receipts", {
  messageId: uuid("message_id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [index("newsletter_callback_receipt_expiry_idx").on(t.expiresAt)]);

export const workerJobLeases = pgTable("worker_job_leases", {
  job: text("job").primaryKey(),
  token: uuid("token").notNull(),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const workerJobReceipts = pgTable("worker_job_receipts", {
  job: text("job").notNull().references(() => workerJobLeases.job),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
}, (t) => [primaryKey({ columns: [t.job, t.scheduledFor] })]);

/** The ministry's default newsletter brand kit (logo, colours, font, button style, mailing address). One row per ministry. */
export const newsletterBrandKits = pgTable("newsletter_brand_kits", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  kit: jsonb("kit").$type<import("../lib/email/blocks").BrandKit>().notNull(),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.tenantId] }), check("newsletter_brand_kit_object", sql`jsonb_typeof(${t.kit})='object' AND pg_column_size(${t.kit})<=4096`)]);

// Hosted newsletter sign-up forms: one pending row per sign-up. Holds digests and the two optional name parts only until the address is confirmed or the
// sign-up expires (then the names are cleared); the address itself is never stored. No foreign key to contacts, so erase and merge need no extra handling
// beyond the before-erase trigger that drops a person's pending rows.
export const newsletterFormSignups = pgTable("newsletter_form_signups", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  formId: uuid("form_id").notNull(),
  versionId: uuid("version_id").notNull(),
  receipt: uuid("receipt").notNull(),
  tokenHash: text("token_hash").notNull(),
  emailProof: text("email_proof").notNull(),
  contactId: uuid("contact_id"),
  listIds: uuid("list_ids").array().notNull(),
  wordingVersion: text("wording_version").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  state: text("state", { enum: ["pending", "confirmed", "blocked", "expired"] }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("newsletter_form_signup_token").on(t.tokenHash),
  unique("newsletter_form_signup_receipt").on(t.tenantId, t.formId, t.receipt),
  foreignKey({ name: "newsletter_form_signup_publication_fk", columns: [t.tenantId, t.formId, t.versionId], foreignColumns: [crmFormPublications.tenantId, crmFormPublications.formId, crmFormPublications.versionId] }),
  index("newsletter_form_signups_form_idx").on(t.tenantId, t.formId, t.state),
  index("newsletter_form_signups_expiry_idx").on(t.expiresAt).where(sql`${t.state} = 'pending'`),
  index("newsletter_form_signups_contact_idx").on(t.tenantId, t.contactId).where(sql`${t.contactId} is not null`),
  check("newsletter_form_signup_hashes", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$' and ${t.emailProof} ~ '^[0-9a-f]{64}$'`),
  check("newsletter_form_signup_lists", sql`cardinality(${t.listIds}) between 1 and 10`),
  check("newsletter_form_signup_names", sql`length(coalesce(${t.firstName}, '')) <= 100 and length(coalesce(${t.lastName}, '')) <= 100 and (${t.state} = 'pending' or (${t.firstName} is null and ${t.lastName} is null))`),
  check("newsletter_form_signup_confirmed", sql`(${t.state} in ('confirmed', 'blocked')) = (${t.confirmedAt} is not null)`),
]);
// Newsletter automations: a trigger (joins a sign-up form, or is added to a list) and ordered steps (send an email, wait, end) kept as one jsonb list validated
// by the app (email steps hold a version 2 email document). Runs and the per-contact log are written only by definer functions; consent is re-checked at every send.
export const newsletterAutomations = pgTable("newsletter_automations", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  state: text("state", { enum: ["draft", "active", "paused"] }).notNull().default("draft"),
  triggerType: text("trigger_type", { enum: ["form", "list"] }).notNull(),
  triggerFormId: uuid("trigger_form_id"),
  triggerListId: uuid("trigger_list_id"),
  steps: jsonb("steps").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "newsletter_automation_form_fk", columns: [t.tenantId, t.triggerFormId], foreignColumns: [forms.tenantId, forms.id] }),
  foreignKey({ name: "newsletter_automation_list_fk", columns: [t.tenantId, t.triggerListId], foreignColumns: [newsletterLists.tenantId, newsletterLists.id] }),
  check("newsletter_automation_name", sql`length(trim(${t.name})) between 1 and 100`),
  check("newsletter_automation_version", sql`${t.version} >= 1`),
  check("newsletter_automation_trigger", sql`(${t.triggerType} = 'form' and ${t.triggerFormId} is not null and ${t.triggerListId} is null) or (${t.triggerType} = 'list' and ${t.triggerListId} is not null and ${t.triggerFormId} is null)`),
  check("newsletter_automation_steps", sql`jsonb_typeof(${t.steps}) = 'array' and jsonb_array_length(${t.steps}) <= 20 and length(${t.steps}::text) <= 600000 and (${t.state} <> 'active' or jsonb_array_length(${t.steps}) > 0)`),
  index("newsletter_automation_state_idx").on(t.tenantId, t.state),
]);

export const newsletterAutomationRuns = pgTable("newsletter_automation_runs", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  automationId: uuid("automation_id").notNull(),
  contactId: uuid("contact_id").notNull(),
  listId: uuid("list_id").notNull(),
  state: text("state", { enum: ["active", "completed", "stopped"] }).notNull().default("active"),
  stopReason: text("stop_reason", { enum: ["consent_withdrawn", "unsubscribed", "suppressed", "no_address", "image_unavailable", "automation_changed"] }),
  stepIndex: integer("step_index").notNull().default(0),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull().defaultNow(),
  lease: uuid("lease"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  attemptId: uuid("attempt_id"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("newsletter_automation_run_contact").on(t.tenantId, t.automationId, t.contactId),
  foreignKey({ name: "newsletter_automation_run_automation_fk", columns: [t.tenantId, t.automationId], foreignColumns: [newsletterAutomations.tenantId, newsletterAutomations.id] }),
  foreignKey({ name: "newsletter_automation_run_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ name: "newsletter_automation_run_list_fk", columns: [t.tenantId, t.listId], foreignColumns: [newsletterLists.tenantId, newsletterLists.id] }),
  index("newsletter_automation_run_due_idx").on(t.nextRunAt).where(sql`${t.state} = 'active'`),
  index("newsletter_automation_run_contact_idx").on(t.tenantId, t.contactId),
  check("newsletter_automation_run_state", sql`(${t.state} = 'active') = (${t.finishedAt} is null) and (${t.state} = 'stopped') = (${t.stopReason} is not null) and ${t.stepIndex} >= 0`),
]);

export const newsletterAutomationLog = pgTable("newsletter_automation_log", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  runId: uuid("run_id").notNull(),
  stepIndex: integer("step_index").notNull(),
  stepType: text("step_type", { enum: ["enter", "email", "wait", "end", "stopped"] }).notNull(),
  outcome: text("outcome", { enum: ["entered", "sent", "unknown", "failed", "waiting", "completed", "stopped"] }).notNull(),
  reason: text("reason"),
  providerRef: text("provider_ref"),
  attemptId: uuid("attempt_id"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "newsletter_automation_log_run_fk", columns: [t.tenantId, t.runId], foreignColumns: [newsletterAutomationRuns.tenantId, newsletterAutomationRuns.id] }).onDelete("cascade"),
  index("newsletter_automation_log_run_idx").on(t.tenantId, t.runId, t.at),
  index("newsletter_automation_log_attempt_idx").on(t.tenantId, t.attemptId).where(sql`${t.attemptId} is not null`),
  check("newsletter_automation_log_shape", sql`${t.stepIndex} >= 0 and length(coalesce(${t.reason}, '')) <= 80`),
]);

/** The content links of an automation's emails, by position, written by the automations worker when clicks are counted. The redirect reads the URL here. */
export const newsletterAutomationClickLinks = pgTable("newsletter_automation_click_links", {
  tenantId: uuid("tenant_id").notNull(),
  automationId: uuid("automation_id").notNull(),
  linkIndex: integer("link_index").notNull(),
  url: text("url").notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.automationId, t.linkIndex] }),
  unique("newsletter_automation_click_link_url").on(t.tenantId, t.automationId, t.url),
  foreignKey({ name: "newsletter_automation_click_link_automation_fk", columns: [t.tenantId, t.automationId], foreignColumns: [newsletterAutomations.tenantId, newsletterAutomations.id] }),
  check("newsletter_automation_click_link_shape", sql`${t.linkIndex} between 0 and 199 and ${t.url} ~ '^https://' and char_length(${t.url}) <= 2000`)]);

// One row per automation email and link for at most 90 days (no address, IP, user agent or device), then only anonymous automation/step/day/link counts remain.
export const newsletterAutomationClicks = pgTable("newsletter_automation_clicks", {
  tenantId: uuid("tenant_id").notNull(),
  automationId: uuid("automation_id").notNull(),
  attemptId: uuid("attempt_id").notNull(),
  stepIndex: integer("step_index").notNull(),
  linkIndex: integer("link_index").notNull(),
  clickedAt: timestamp("clicked_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.attemptId, t.linkIndex] }),
  index("newsletter_automation_click_retention_idx").on(t.clickedAt),
  index("newsletter_automation_click_automation_idx").on(t.tenantId, t.automationId, t.clickedAt),
  foreignKey({ name: "newsletter_automation_click_link_fk", columns: [t.tenantId, t.automationId, t.linkIndex], foreignColumns: [newsletterAutomationClickLinks.tenantId, newsletterAutomationClickLinks.automationId, newsletterAutomationClickLinks.linkIndex] }),
  check("newsletter_automation_click_step", sql`${t.stepIndex} >= 0`)]);

export const newsletterAutomationClickCounts = pgTable("newsletter_automation_click_counts", {
  tenantId: uuid("tenant_id").notNull(),
  automationId: uuid("automation_id").notNull(),
  stepIndex: integer("step_index").notNull(),
  day: date("day").notNull(),
  linkIndex: integer("link_index").notNull(),
  count: bigint("count", { mode: "number" }).notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.automationId, t.stepIndex, t.day, t.linkIndex] }),
  foreignKey({ name: "newsletter_automation_click_count_link_fk", columns: [t.tenantId, t.automationId, t.linkIndex], foreignColumns: [newsletterAutomationClickLinks.tenantId, newsletterAutomationClickLinks.automationId, newsletterAutomationClickLinks.linkIndex] }),
  check("newsletter_automation_click_count_shape", sql`${t.count} > 0 and ${t.stepIndex} >= 0`)]);

// Docs (slice 1). A ministry's documents: folders (nested), docs, and the ordered page tree of each doc. Rich content is Tiptap JSON, sanitised again on the server.
export const docFolders = pgTable("doc_folders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  parentId: uuid("parent_id"),
  name: text("name").notNull(), position: integer("position").notNull().default(0),
  ownerId: text("owner_id").notNull().references(() => users.id),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("doc_folders_tenant_id_uq").on(t.tenantId, t.id), index("doc_folders_parent_idx").on(t.tenantId, t.parentId),
  foreignKey({ name: "doc_folders_parent_fk", columns: [t.tenantId, t.parentId], foreignColumns: [t.tenantId, t.id] }).onDelete("restrict"),
  uniqueIndex("doc_folders_name_uq").on(t.tenantId, sql`coalesce(${t.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`, sql`lower(${t.name})`).where(sql`${t.archivedAt} is null`),
  check("doc_folders_name_len", sql`char_length(btrim(${t.name})) between 1 and 80 and ${t.name}=btrim(${t.name})`), check("doc_folders_not_own_parent", sql`${t.parentId} is distinct from ${t.id}`)]);
export const docs = pgTable("docs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  folderId: uuid("folder_id"),
  // `kind`: slice 1 creates documents only; spreadsheets will live in Docs too, so one folder tree holds both. `docs.id` stays stable for later hooks (live-stream sermon notes, imported copies).
  kind: text("kind").$type<"document" | "spreadsheet">().notNull().default("document"),
  // Who can read: `private` (the owner, people it is shared with, owners and admins) or `ministry` (every member, at `ministryAccess`). The public link is hard-off unless the non-production gate allows it.
  visibility: text("visibility").$type<"private" | "ministry">().notNull().default("private"), ministryAccess: text("ministry_access").$type<"view" | "comment" | "edit">().notNull().default("view"),
  publicEnabled: boolean("public_enabled").notNull().default(false), publicTokenHash: text("public_token_hash"), wiki: boolean("wiki").notNull().default(false),
  title: text("title").notNull(), ownerId: text("owner_id").notNull().references(() => users.id),
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }), deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("docs_tenant_id_uq").on(t.tenantId, t.id), unique("docs_id_owner_uq").on(t.id, t.ownerId), index("docs_folder_idx").on(t.tenantId, t.folderId, t.updatedAt),
  foreignKey({ name: "docs_folder_fk", columns: [t.tenantId, t.folderId], foreignColumns: [docFolders.tenantId, docFolders.id] }).onDelete("restrict"),
  check("docs_title_len", sql`char_length(${t.title}) <= 200`), check("docs_kind_known", sql`${t.kind} in ('document','spreadsheet')`), check("docs_visibility_known", sql`${t.visibility} in ('private','ministry') and ${t.ministryAccess} in ('view','comment','edit')`),
  uniqueIndex("docs_public_token_uq").on(t.publicTokenHash).where(sql`${t.publicTokenHash} is not null`)]);
export const docPages = pgTable("doc_pages", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), docId: uuid("doc_id").notNull(), parentId: uuid("parent_id"),
  position: integer("position").notNull().default(0),
  title: text("title").notNull().default(""), icon: text("icon"), subtitle: text("subtitle").notNull().default(""),
  // The body is the editor engine's own JSON; `engine` names the engine and `schemaVersion` its content schema, so the engine can be replaced without guessing.
  engine: text("engine").notNull().default("tiptap"), schemaVersion: integer("schema_version").notNull().default(1),
  content: jsonb("content").$type<import("../lib/docs").DocContent>().notNull(),
  style: jsonb("style").$type<import("../lib/docs").PageStyle>().notNull().default({}),
  protected: boolean("protected").notNull().default(false), version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id), updatedBy: text("updated_by").references(() => users.id),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("doc_pages_doc_id_uq").on(t.docId, t.id), index("doc_pages_tree_idx").on(t.docId, t.parentId, t.position),
  foreignKey({ name: "doc_pages_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }).onDelete("restrict"),
  foreignKey({ name: "doc_pages_parent_fk", columns: [t.docId, t.parentId], foreignColumns: [t.docId, t.id] }).onDelete("restrict"),
  check("doc_pages_title_len", sql`char_length(${t.title}) <= 200`), check("doc_pages_subtitle_len", sql`char_length(${t.subtitle}) <= 200`), check("doc_pages_engine_known", sql`${t.engine} in ('tiptap')`), check("doc_pages_content_object", sql`jsonb_typeof(${t.content})='object' AND pg_column_size(${t.content})<=524288`),
  check("doc_pages_style_object", sql`jsonb_typeof(${t.style})='object' AND pg_column_size(${t.style})<=2048`), check("doc_pages_not_own_parent", sql`${t.parentId} is distinct from ${t.id}`)]);
export const docFavorites = pgTable("doc_favorites", {
  tenantId: uuid("tenant_id").notNull(), docId: uuid("doc_id").notNull(), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  placement: text("placement").$type<"top" | "sidebar">().notNull().default("top"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.docId, t.userId] }), foreignKey({ name: "doc_favorites_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }).onDelete("cascade")]);

// Docs slice 2: sharing, comments, relationships, templates, history, attachments and in-app notifications. No table here points to `contacts` (erase and merge stay untouched):
// a link to a person is a plain id that is looked up, with the viewer's own CRM rights, when it is read.
export const docShares = pgTable("doc_shares", {
  tenantId: uuid("tenant_id").notNull(), docId: uuid("doc_id").notNull(),
  // The doc's owner, copied in and pinned to the real owner by a composite foreign key, so the write policy can name who may share without reading `docs` (whose policy reads this table).
  ownerId: text("owner_id").notNull(), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").$type<"view" | "comment" | "edit">().notNull(), createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.docId, t.userId] }), foreignKey({ name: "doc_shares_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }).onDelete("cascade"), foreignKey({ name: "doc_shares_owner_fk", columns: [t.docId, t.ownerId], foreignColumns: [docs.id, docs.ownerId] }).onDelete("cascade"), check("doc_shares_role_known", sql`${t.role} in ('view','comment','edit')`)]);
/** 0348: the unfinished onboarding answers of one person (own row only). Lists match src/lib/onboarding-store.ts. */
export const onboardingResume = pgTable("onboarding_resume", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  audience: text("audience").$type<Audience>(), goal: text("goal").$type<"connect" | "events" | "giving" | "community">(), ministryName: text("ministry_name"),
  step: text("step").$type<"type" | "goal" | "name" | "plan">().notNull(),
  wishPlan: text("wish_plan").$type<"starter" | "pro" | "organization">(), wishInterval: text("wish_interval").$type<"month" | "year">(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("onboarding_resume_audience", sql`${t.audience} is null or ${t.audience} in ('church', 'ministry_nonprofit', 'evangelist_missionary', 'creator')`),
  check("onboarding_resume_goal", sql`${t.goal} is null or ${t.goal} in ('connect', 'events', 'giving', 'community')`),
  check("onboarding_resume_name", sql`${t.ministryName} is null or (length(${t.ministryName}) between 1 and 120 and ${t.ministryName} = btrim(${t.ministryName}) and ${t.ministryName} !~ '[[:cntrl:]]')`),
  check("onboarding_resume_step", sql`${t.step} in ('type', 'goal', 'name', 'plan')`),
  check("onboarding_resume_wish_plan", sql`${t.wishPlan} is null or ${t.wishPlan} in ('starter', 'pro', 'organization')`),
  check("onboarding_resume_wish_interval", sql`${t.wishInterval} is null or ${t.wishInterval} in ('month', 'year')`),
]);
/** 0348: "I want Starter", one per ministry, read and written by its current owner only. */
export const planWishes = pgTable("plan_wishes", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  plan: text("plan").$type<"starter" | "pro" | "organization">().notNull(), createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  billingInterval: text("billing_interval").$type<"month" | "year">(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("plan_wishes_plan", sql`${t.plan} in ('starter', 'pro', 'organization')`),
  check("plan_wishes_interval", sql`${t.billingInterval} is null or ${t.billingInterval} in ('month', 'year')`),
]);
/** 0348: the goal chosen at the start and whether "First steps" was hidden. Owners and admins only; ministries from before have no row. */
export const ministryFirstSteps = pgTable("ministry_first_steps", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  goal: text("goal").$type<"connect" | "events" | "giving" | "community">(), hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  // The second list once it has started, with the goal and type it was made for: it appears once.
  nextSteps: jsonb("next_steps").$type<{ for: string; steps: string[] }>(),
  // Steps once seen done: a record deleted later (form answers are kept 90 days) never unticks one.
  stepsDone: jsonb("steps_done").$type<string[]>(),
}, (t) => [check("ministry_first_steps_goal", sql`${t.goal} is null or ${t.goal} in ('connect', 'events', 'giving', 'community')`)]);

/** "Share this page": one person gets view, comment or edit on one page of a doc, and no access to the rest of it. Same denormalised owner as `doc_shares`, for the same reason. */
export const docPageShares = pgTable("doc_page_shares", {
  tenantId: uuid("tenant_id").notNull(), docId: uuid("doc_id").notNull(), pageId: uuid("page_id").notNull(),
  ownerId: text("owner_id").notNull(), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").$type<"view" | "comment" | "edit">().notNull(), createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.pageId, t.userId] }), index("doc_page_shares_user_idx").on(t.userId, t.docId),
  foreignKey({ name: "doc_page_shares_page_fk", columns: [t.docId, t.pageId], foreignColumns: [docPages.docId, docPages.id] }).onDelete("cascade"),
  foreignKey({ name: "doc_page_shares_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }).onDelete("cascade"),
  foreignKey({ name: "doc_page_shares_owner_fk", columns: [t.docId, t.ownerId], foreignColumns: [docs.id, docs.ownerId] }).onDelete("cascade")]);
export const docComments = pgTable("doc_comments", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), docId: uuid("doc_id").notNull(), pageId: uuid("page_id").notNull(), parentId: uuid("parent_id"),
  authorId: text("author_id").notNull().references(() => users.id), body: text("body").notNull(), quote: text("quote"),
  status: text("status").$type<"open" | "resolved">().notNull().default("open"), assigneeId: text("assignee_id").references(() => users.id), resolvedBy: text("resolved_by").references(() => users.id), resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  mentions: text("mentions").array().notNull().default(sql`ARRAY[]::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("doc_comments_page_idx").on(t.docId, t.pageId, t.createdAt), foreignKey({ name: "doc_comments_page_fk", columns: [t.docId, t.pageId], foreignColumns: [docPages.docId, docPages.id] }).onDelete("cascade"),
  foreignKey({ name: "doc_comments_parent_fk", columns: [t.parentId], foreignColumns: [t.id] }).onDelete("cascade"), foreignKey({ name: "doc_comments_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }),
  check("doc_comments_body_len", sql`char_length(btrim(${t.body})) between 1 and 2000`), check("doc_comments_quote_len", sql`${t.quote} is null or char_length(${t.quote}) <= 300`), check("doc_comments_status_known", sql`${t.status} in ('open','resolved')`)]);
export const docLinks = pgTable("doc_links", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), docId: uuid("doc_id").notNull(), pageId: uuid("page_id"),
  targetKind: text("target_kind").$type<"contact" | "task" | "doc">().notNull(), targetId: uuid("target_id").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("doc_links_target_idx").on(t.tenantId, t.targetKind, t.targetId), uniqueIndex("doc_links_uq").on(t.docId, sql`coalesce(${t.pageId}, '00000000-0000-0000-0000-000000000000'::uuid)`, t.targetKind, t.targetId),
  foreignKey({ name: "doc_links_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }), foreignKey({ name: "doc_links_page_fk", columns: [t.docId, t.pageId], foreignColumns: [docPages.docId, docPages.id] }).onDelete("cascade"),
  check("doc_links_kind_known", sql`${t.targetKind} in ('contact','task','doc')`)]);
export const docTemplates = pgTable("doc_templates", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  name: text("name").notNull(), category: text("category").notNull().default("other"), description: text("description").notNull().default(""),
  pages: jsonb("pages").$type<import("../lib/docs").TemplatePage[]>().notNull(), version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id), updatedBy: text("updated_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("doc_templates_tenant_idx").on(t.tenantId, t.category), check("doc_templates_name_len", sql`char_length(btrim(${t.name})) between 1 and 80`), check("doc_templates_desc_len", sql`char_length(${t.description}) <= 200`),
  check("doc_templates_category_known", sql`${t.category} in ('meetings','worship','events','people','planning','other')`), check("doc_templates_pages", sql`jsonb_typeof(${t.pages})='array' and pg_column_size(${t.pages})<=524288`)]);
export const docPageVersions = pgTable("doc_page_versions", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), docId: uuid("doc_id").notNull(), pageId: uuid("page_id").notNull(),
  number: integer("number").notNull(), title: text("title").notNull().default(""), content: jsonb("content").$type<import("../lib/docs").DocContent>().notNull(),
  reason: text("reason").$type<"autosave" | "restore" | "template" | "import">().notNull().default("autosave"),
  createdBy: text("created_by").notNull().references(() => users.id), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("doc_page_versions_page_idx").on(t.pageId, t.createdAt), foreignKey({ name: "doc_page_versions_page_fk", columns: [t.docId, t.pageId], foreignColumns: [docPages.docId, docPages.id] }).onDelete("cascade"),
  foreignKey({ name: "doc_page_versions_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }), check("doc_page_versions_content", sql`jsonb_typeof(${t.content})='object' and pg_column_size(${t.content})<=524288`),
  check("doc_page_versions_reason", sql`${t.reason} in ('autosave','restore','template','import')`)]);
export const docAttachments = pgTable("doc_attachments", {
  tenantId: uuid("tenant_id").notNull(), docId: uuid("doc_id").notNull(), fileId: uuid("file_id").notNull().references(() => files.id, { onDelete: "cascade" }),
  attachedBy: text("attached_by").notNull().references(() => users.id), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.docId, t.fileId] }), foreignKey({ name: "doc_attachments_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] })]);
export const docNotifications = pgTable("doc_notifications", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"mention" | "reply" | "assigned" | "shared">().notNull(), docId: uuid("doc_id").notNull(), pageId: uuid("page_id"), commentId: uuid("comment_id"),
  actorId: text("actor_id").notNull().references(() => users.id), readAt: timestamp("read_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("doc_notifications_user_idx").on(t.userId, t.createdAt), foreignKey({ name: "doc_notifications_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }).onDelete("cascade"),
  check("doc_notifications_kind_known", sql`${t.kind} in ('mention','reply','assigned','shared')`)]);
// ---- Link in bio (migration 0094) ------------------------------------------------------------------------------------------------------------------------
// One public page per ministry. `draft` is what the editor saves; `published` is the immutable copy the public address serves. Anonymous reads and writes go through
// SECURITY DEFINER functions (public page, photo, click, message), never straight to a table. Policies, grants and the functions are in the migration.
export const bioPages = pgTable("bio_pages", {
  handleLocked: boolean("handle_locked").notNull().default(false),
  // 0300: 'unlisted' works by its link but is never indexed or listed in a directory. Draft is `status`.
  visibility: text("visibility").$type<"public" | "unlisted">().notNull().default("public"),
  profileLogoId: uuid("profile_logo_id"), profileCoverId: uuid("profile_cover_id"),
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  handle: text("handle").notNull(),
  status: text("status").$type<"draft" | "published">().notNull().default("draft"),
  draft: jsonb("draft").$type<import("../lib/link-in-bio").BioDefinition>().notNull(),
  version: integer("version").notNull().default(1),
  photoFileId: uuid("photo_file_id"),
  coverFileId: uuid("cover_file_id"),
  published: jsonb("published").$type<import("../lib/link-in-bio").BioDefinition>(),
  publishedPhotoFileId: uuid("published_photo_file_id"),
  publishedCoverFileId: uuid("published_cover_file_id"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("bio_pages_tenant_id_uq").on(t.tenantId, t.id), unique("bio_pages_tenant_uq").on(t.tenantId), uniqueIndex("bio_pages_handle_uq").on(t.handle),
  check("bio_pages_handle", sql`public.valid_bio_handle(${t.handle})`), check("bio_pages_visibility", sql`${t.visibility} in ('public','unlisted')`), check("bio_pages_status", sql`${t.status} in ('draft','published')`),
  check("bio_pages_draft", sql`jsonb_typeof(${t.draft})='object' and ${t.draft}->>'kind'='bio-v1' and pg_column_size(${t.draft})<=65536`),
  check("bio_pages_published", sql`(${t.status}='published') = (${t.published} is not null) and (${t.published} is null or (jsonb_typeof(${t.published})='object' and pg_column_size(${t.published})<=65536))`)]);
// 0300: the one namespace of public addresses (/@handle): a ministry's link in bio and blog, and a person's page. Written only by the database
// (triggers and definer functions). A row with no owner is held: the address was published once and may not be taken over.
export const publicAddresses = pgTable("public_addresses", {
  handle: text("handle").primaryKey(),
  /** The handle with look-alike characters folded, so one address cannot imitate another owner's. */
  skeleton: text("skeleton").notNull(),
  tenantId: uuid("tenant_id").references(() => workspaces.tenantId, { onDelete: "set null" }),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  bio: boolean("bio").notNull().default(false),
  blog: boolean("blog").notNull().default(false),
  /** Another ministry whose blog already used this handle before the registry: it takes the address over if the holder leaves it. */
  sharedBlogTenantId: uuid("shared_blog_tenant_id").references(() => workspaces.tenantId, { onDelete: "set null" }),
  /** A person's address once their web page was on with it: it can no longer change. */
  locked: boolean("locked").notNull().default(false),
  /** When a person confirmed their public web page; null while it is off (the default). */
  webConfirmedAt: timestamp("web_confirmed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("public_addresses_skeleton_idx").on(t.skeleton), index("public_addresses_tenant_idx").on(t.tenantId),
  uniqueIndex("public_addresses_user_uq").on(t.userId), check("public_addresses_owner", sql`${t.tenantId} is null or ${t.userId} is null`)]);
// A deleted person's address, blocked for 90 days: a hash of its folded form and an end date, nothing that names them. Removed by retention.
export const publicAddressHolds = pgTable("public_address_holds", {
  hash: text("hash").primaryKey(),
  until: timestamp("until", { withTimezone: true }).notNull(),
}, (t) => [index("public_address_holds_until_idx").on(t.until)]);
export const bioFiles = pgTable("bio_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), pageId: uuid("page_id").notNull(),
  uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
  key: text("key").notNull().unique(), kind: text("kind").notNull().default("photo"), name: text("name").notNull(), mime: text("mime").notNull(), size: integer("size").notNull(),
  checksum: text("checksum").notNull(), status: text("status").$type<"pending" | "uploaded" | "quarantined" | "ready">().notNull().default("pending"),
  galleryUnusedSince: timestamp("gallery_unused_since", { withTimezone: true }).defaultNow(),
  retiredAt: timestamp("retired_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("bio_files_page").on(t.tenantId, t.pageId), foreignKey({ columns: [t.tenantId, t.pageId], foreignColumns: [bioPages.tenantId, bioPages.id] }).onDelete("cascade"),
  check("bio_file_kind", sql`${t.kind} in ('photo','cover','gallery')`), check("bio_file_mime", sql`${t.mime} in ('image/jpeg','image/png','image/webp')`),
  check("bio_file_name", sql`length(btrim(${t.name})) between 1 and 200`), check("bio_file_size", sql`${t.size} between 1 and 10485760`),
  check("bio_file_checksum", sql`${t.checksum} ~ '^[a-f0-9]{64}$'`), check("bio_file_status", sql`${t.status} in ('pending','uploaded','quarantined','ready')`),
  check("bio_file_key", sql`${t.key} = 'workspaces/' || ${t.tenantId}::text || '/bio/' || ${t.pageId}::text || '/files/' || ${t.id}::text`),
  index("bio_gallery_cleanup_due").on(t.galleryUnusedSince, t.id).where(sql`${t.kind} = 'gallery'`),
]);
export const bioGalleryCleanupRuns = pgTable("bio_gallery_cleanup_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  deleted: integer("deleted").notNull(),
  failed: integer("failed").notNull(),
}, (t) => [
  check("bio_gallery_cleanup_runs_deleted_check", sql`${t.deleted} between 0 and 50`),
  check("bio_gallery_cleanup_runs_failed_check", sql`${t.failed} between 0 and 50`),
]);

// Aggregate clicks only: a block, a day and a count. No visitor, address, agent or referrer is kept.
export const bioClicks = pgTable("bio_clicks", {
  tenantId: uuid("tenant_id").notNull(), pageId: uuid("page_id").notNull(), blockId: text("block_id").notNull(), day: date("day").notNull(), clicks: integer("clicks").notNull(),
}, (t) => [primaryKey({ columns: [t.pageId, t.blockId, t.day] }), foreignKey({ columns: [t.tenantId, t.pageId], foreignColumns: [bioPages.tenantId, bioPages.id] }).onDelete("cascade"),
  check("bio_clicks_block", sql`${t.blockId} ~ '^[a-z0-9]{8}$'`), check("bio_clicks_count", sql`${t.clicks} > 0`)]);
// UTC page-view totals. Visitor keys are used only by the existing short-lived click quota.
export const bioPageViews = pgTable("bio_page_views", {
  tenantId: uuid("tenant_id").notNull(),
  pageId: uuid("page_id").notNull(),
  day: date("day").notNull(),
  views: integer("views").notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.pageId, t.day] }),
  foreignKey({ columns: [t.tenantId, t.pageId], foreignColumns: [bioPages.tenantId, bioPages.id] }).onDelete("cascade"),
  check("bio_page_views_count", sql`${t.views} > 0`),
]);
// "Message me" submissions: stored like hosted form responses (90 days), tied to the CRM person they created or matched. Erasing or merging that person removes or moves them.
export const bioMessages = pgTable("bio_messages", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull(), pageId: uuid("page_id").notNull(), contactId: uuid("contact_id").notNull(),
  name: text("name").notNull(), email: text("email").notNull(), body: text("body").notNull(), notice: text("notice").notNull(),
  status: text("status").$type<"new" | "handled">().notNull().default("new"), requestHash: text("request_hash").notNull(), createdContact: boolean("created_contact").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }), index("bio_messages_listing_idx").on(t.tenantId, t.createdAt, t.id), index("bio_messages_contact_idx").on(t.tenantId, t.contactId),
  foreignKey({ columns: [t.tenantId, t.pageId], foreignColumns: [bioPages.tenantId, bioPages.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  check("bio_messages_status", sql`${t.status} in ('new','handled')`), check("bio_messages_hash", sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),
  check("bio_messages_lengths", sql`length(${t.name}) between 1 and 100 and length(${t.email}) between 3 and 254 and length(${t.body}) between 1 and 2000`),
  check("bio_messages_expiry", sql`${t.expiresAt} > ${t.createdAt}`)]);
export const bioQuotas = pgTable("bio_quotas", { scope: text("scope").notNull(), minute: timestamp("minute", { withTimezone: true }).notNull(), attempts: integer("attempts").notNull() },
  (t) => [primaryKey({ columns: [t.scope, t.minute] }), index("bio_quota_expiry_idx").on(t.minute)]);
export const bioReceipts = pgTable("bio_receipts", { id: uuid("id").primaryKey(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull() }, (t) => [index("bio_receipt_expiry_idx").on(t.expiresAt)]);
// Ads server (migration 0098). Metadata, numeric results and lead records only: no creative copy beyond what is needed, no provider tokens, no raw responses.
const inList = (values: readonly string[]) => sql.raw(values.map(v => "'" + v + "'").join(", "));
export const adsAccounts = pgTable("ads_accounts", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  connectionId: uuid("connection_id").notNull(), network: text("network").$type<typeof adNetworks[number]>().notNull(),
  externalRef: text("external_ref").notNull(), name: text("name").notNull(), currency: text("currency"), timezone: text("timezone"),
  status: text("status").notNull().default("active"), health: jsonb("health").$type<Record<string, { state: string; fixUrl?: string | null }>>().notNull().default({}),
  lastRefusal: jsonb("last_refusal").$type<{ code: string; fixUrl: string | null } | null>(), healthCheckedAt: timestamp("health_checked_at", { withTimezone: true }),
  syncedAt: timestamp("synced_at", { withTimezone: true }), syncState: text("sync_state").notNull().default("pending"),
  // 0104: scheduled results sync (worker role). A lease keeps two workers off the same account; failures back the next attempt off.
  syncDueAt: timestamp("sync_due_at", { withTimezone: true }).notNull().defaultNow(), syncLease: uuid("sync_lease"), syncLeasedUntil: timestamp("sync_leased_until", { withTimezone: true }), syncFailures: integer("sync_failures").notNull().default(0),
  version: integer("version").notNull().default(1), createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_accounts_connection_fk", columns: [t.tenantId, t.connectionId], foreignColumns: [socialConnections.tenantId, socialConnections.id] }),
  uniqueIndex("ads_accounts_ref_idx").on(t.tenantId, t.connectionId, t.externalRef),
  check("ads_accounts_shape", sql`${t.network} in (${inList(adNetworks)}) and length(${t.externalRef}) between 1 and 200 and length(${t.name}) between 1 and 200
    and ${t.status} in ('active','restricted','disabled','closed','unknown') and ${t.syncState} in ('pending','ready','failing','delayed') and jsonb_typeof(${t.health}) = 'object' and pg_column_size(${t.health}) <= 4096`),
]);
const entityColumns = () => ({
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(),
  externalRef: text("external_ref"), name: text("name").notNull(), status: text("status").$type<typeof adStatuses[number]>().notNull().default("paused"),
  version: integer("version").notNull().default(1), syncedAt: timestamp("synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const adsCampaigns = pgTable("ads_campaigns", {
  ...entityColumns(), goal: text("goal").$type<typeof adGoals[number]>().notNull(),
  budgetAmount: numeric("budget_amount", { precision: 14, scale: 2, mode: "number" }), budgetType: text("budget_type"), budgetLevel: text("budget_level"),
  sharedBudgetRef: text("shared_budget_ref"), startDate: date("start_date"), endDate: date("end_date"), bidding: jsonb("bidding").$type<{ costType: string; unitCost?: number } | null>(),
  specialAdCategories: text("special_ad_categories").array().notNull().default(sql`'{}'::text[]`), attributionModel: text("attribution_model").notNull().default("default"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_campaigns_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_campaigns_ref_idx").on(t.tenantId, t.adAccountId, t.externalRef), index("ads_campaigns_account_idx").on(t.tenantId, t.adAccountId, t.status),
  check("ads_campaigns_shape", sql`${t.goal} in (${inList(adGoals)}) and ${t.status} in (${inList(adStatuses)}) and length(${t.name}) between 1 and 200 and ${t.budgetAmount} >= 0
    and (${t.budgetType} is null or ${t.budgetType} in ('daily','lifetime')) and (${t.budgetLevel} is null or ${t.budgetLevel} in ('campaign','adset'))
    and (${t.budgetType} is distinct from 'lifetime' or ${t.endDate} is not null) and (${t.startDate} is null or ${t.endDate} is null or ${t.endDate} >= ${t.startDate})`),
]);
export const adsAdSets = pgTable("ads_ad_sets", {
  ...entityColumns(), campaignId: uuid("campaign_id").notNull(),
  budgetAmount: numeric("budget_amount", { precision: 14, scale: 2, mode: "number" }), budgetType: text("budget_type"), startDate: date("start_date"), endDate: date("end_date"),
  bidding: jsonb("bidding").$type<{ costType: string; unitCost?: number } | null>(), targeting: jsonb("targeting").$type<Record<string, unknown>>().notNull().default({}),
  rawTargeting: jsonb("raw_targeting").$type<Record<string, unknown> | null>(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_ad_sets_campaign_fk", columns: [t.tenantId, t.campaignId], foreignColumns: [adsCampaigns.tenantId, adsCampaigns.id] }),
  foreignKey({ name: "ads_ad_sets_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_ad_sets_ref_idx").on(t.tenantId, t.adAccountId, t.externalRef), index("ads_ad_sets_campaign_idx").on(t.tenantId, t.campaignId),
  check("ads_ad_sets_shape", sql`${t.status} in (${inList(adStatuses)}) and length(${t.name}) between 1 and 200 and ${t.budgetAmount} >= 0 and (${t.budgetType} is null or ${t.budgetType} in ('daily','lifetime'))
    and jsonb_typeof(${t.targeting}) = 'object' and pg_column_size(${t.targeting}) <= 16384 and (${t.rawTargeting} is null or pg_column_size(${t.rawTargeting}) <= 16384)`),
]);
export const adsAds = pgTable("ads_ads", {
  ...entityColumns(), campaignId: uuid("campaign_id").notNull(), adSetId: uuid("ad_set_id").notNull(), format: text("format").notNull(),
  creativeRef: text("creative_ref"), sourcePostRef: text("source_post_ref"), leadFormId: uuid("lead_form_id"),
  reviewStatus: text("review_status").notNull().default("unknown"), reviewReason: text("review_reason"), deliveryIssue: text("delivery_issue"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_ads_ad_set_fk", columns: [t.tenantId, t.adSetId], foreignColumns: [adsAdSets.tenantId, adsAdSets.id] }),
  foreignKey({ name: "ads_ads_campaign_fk", columns: [t.tenantId, t.campaignId], foreignColumns: [adsCampaigns.tenantId, adsCampaigns.id] }),
  foreignKey({ name: "ads_ads_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_ads_ref_idx").on(t.tenantId, t.adAccountId, t.externalRef), index("ads_ads_ad_set_idx").on(t.tenantId, t.adSetId),
  check("ads_ads_shape", sql`${t.status} in (${inList(adStatuses)}) and length(${t.name}) between 1 and 200 and ${t.format} in ('image','video','carousel','document','event','text','messaging','call')
    and ${t.reviewStatus} in ('unknown','in_review','approved','rejected') and (${t.reviewReason} is null or length(${t.reviewReason}) <= 500) and (${t.deliveryIssue} is null or length(${t.deliveryIssue}) <= 500)`),
]);
export const adsResults = pgTable("ads_results", {
  tenantId: uuid("tenant_id").notNull(), adAccountId: uuid("ad_account_id").notNull(), level: text("level").notNull(), entityId: uuid("entity_id").notNull(),
  day: date("day").notNull(), attributionModel: text("attribution_model").notNull().default("default"), capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(),
  metrics: jsonb("metrics").$type<ResultMetrics>().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.level, t.entityId, t.day, t.attributionModel] }),
  foreignKey({ name: "ads_results_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  index("ads_results_day_idx").on(t.day, t.tenantId),
  check("ads_results_shape", sql`${t.level} in ('campaign','adset','ad') and jsonb_typeof(${t.metrics}) = 'object'
    and ${t.metrics} - array['spend','impressions','reach','clicks','ctr','cpc','cpm','results','costPerResult','conversions','leads'] = '{}'::jsonb
    and not jsonb_path_exists(${t.metrics}, '$.keyvalue() ? (@.value.type() != "number")')`),
]);
export const adsLaunchRequests = pgTable("ads_launch_requests", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(),
  kind: text("kind").notNull(), payload: jsonb("payload").$type<Record<string, unknown>>().notNull(), status: text("status").notNull().default("draft"),
  reviewHash: text("review_hash"), reviewedBy: text("reviewed_by").references(() => users.id), reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  validation: jsonb("validation").$type<{ ok: boolean; problems: string[] } | null>(), idempotencyKey: uuid("idempotency_key"),
  resultCampaignId: uuid("result_campaign_id"), resultAdSetId: uuid("result_ad_set_id"), resultAdId: uuid("result_ad_id"), errorCode: text("error_code"),
  version: integer("version").notNull().default(1), createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_launch_requests_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_launch_requests_key_idx").on(t.tenantId, t.idempotencyKey).where(sql`${t.idempotencyKey} is not null`),
  index("ads_launch_requests_account_idx").on(t.tenantId, t.adAccountId, t.createdAt),
  check("ads_launch_requests_shape", sql`${t.kind} in ('campaign','boost','add_ad') and ${t.status} in ('draft','reviewed','launching','launched','failed','ambiguous','cancelled')
    and pg_column_size(${t.payload}) <= 65536 and (${t.status} not in ('reviewed','launching','launched','ambiguous') or ${t.reviewHash} is not null)`),
]);
export const adsOperations = pgTable("ads_operations", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), idempotencyKey: uuid("idempotency_key").notNull(),
  op: text("op").notNull(), targetLevel: text("target_level"), targetId: uuid("target_id"), summary: jsonb("summary").$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").notNull().default("pending"), errorCode: text("error_code"), actorId: text("actor_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_operations_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_operations_key_idx").on(t.tenantId, t.idempotencyKey),
  check("ads_operations_shape", sql`${t.op} in ('status','bulk_status','rename','budget','delete') and ${t.status} in ('pending','applied','failed','ambiguous') and pg_column_size(${t.summary}) <= 8192`),
]);
export const adsLeadForms = pgTable("ads_lead_forms", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), externalRef: text("external_ref"),
  name: text("name").notNull(), status: text("status").notNull().default("active"), consentText: text("consent_text").notNull(), privacyUrl: text("privacy_url").notNull(),
  questions: jsonb("questions").$type<string[]>().notNull(),
  // 0104: which consent each explicit lead-form question grants once a lead becomes a contact (purpose -> question key). Nothing is granted unless the form asked and the person answered yes.
  consentQuestions: jsonb("consent_questions").$type<Record<string, string>>().notNull().default({}), createdBy: text("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // 0105: forms built in Harvest keep the exact immutable version they were published from and, per consent question, the wording id and exact text shown (purpose -> {key, wording, text}).
  formId: uuid("form_id"), formVersionId: uuid("form_version_id"),
  consentTexts: jsonb("consent_texts").$type<Record<string, { key: string; wording: string; text: string }>>().notNull().default({}),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_lead_forms_version_fk", columns: [t.tenantId, t.formVersionId], foreignColumns: [formVersions.tenantId, formVersions.id] }),
  foreignKey({ name: "ads_lead_forms_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_lead_forms_ref_idx").on(t.tenantId, t.adAccountId, t.externalRef),
  check("ads_lead_forms_shape", sql`length(${t.name}) between 1 and 120 and length(${t.consentText}) between 1 and 1000 and ${t.status} in ('active','archived') and jsonb_typeof(${t.questions}) = 'array' and jsonb_typeof(${t.consentTexts}) = 'object' and pg_column_size(${t.consentTexts}) <= 4096`),
]);
export const adsLeads = pgTable("ads_leads", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), network: text("network").notNull(),
  leadRef: text("lead_ref").notNull(), formRef: text("form_ref"), campaignRef: text("campaign_ref"), adRef: text("ad_ref"),
  status: text("status").$type<typeof adLeadStatuses[number]>().notNull().default("new"),
  // Answers the person gave and the exact consent text shown on the form, kept as evidence. No CRM contact exists and no consent is implied until a person reviews it.
  fields: jsonb("fields").$type<Record<string, string>>().notNull().default({}), consentText: text("consent_text"), submittedAt: timestamp("submitted_at", { withTimezone: true }),
  // 0104: set when an owner or admin converts the lead into a CRM contact (explicit action, existing consent and provenance rules).
  contactId: uuid("contact_id"), convertedAt: timestamp("converted_at", { withTimezone: true }),
  // 0105: the exact immutable form version the lead answered (set when the lead's form was published from Harvest).
  formVersionId: uuid("form_version_id"),
  version: integer("version").notNull().default(1), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_leads_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  foreignKey({ name: "ads_leads_form_version_fk", columns: [t.tenantId, t.formVersionId], foreignColumns: [formVersions.tenantId, formVersions.id] }),
  foreignKey({ name: "ads_leads_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_leads_ref_idx").on(t.tenantId, t.adAccountId, t.leadRef), index("ads_leads_status_idx").on(t.tenantId, t.status, t.createdAt),
  check("ads_leads_shape", sql`${t.status} in (${inList(adLeadStatuses)}) and ${t.network} in (${inList(adNetworks)}) and length(${t.leadRef}) between 1 and 200
    and jsonb_typeof(${t.fields}) = 'object' and pg_column_size(${t.fields}) <= 8192 and (${t.consentText} is null or length(${t.consentText}) <= 1000)`),
]);
// 0105: an ad lead form version published to a network's instant form. A version with a row here is frozen (the form_versions trigger refuses edits), so leads keep an exact reference.
export const adsFormPublications = pgTable("ads_form_publications", {
  tenantId: uuid("tenant_id").notNull(), formId: uuid("form_id").notNull(), versionId: uuid("version_id").notNull(), leadFormId: uuid("lead_form_id").notNull(),
  publishedBy: text("published_by").notNull().references(() => users.id), definition: jsonb("definition").notNull(), publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.versionId] }),
  foreignKey({ name: "ads_form_publications_form_fk", columns: [t.tenantId, t.formId], foreignColumns: [forms.tenantId, forms.id] }),
  foreignKey({ name: "ads_form_publications_version_fk", columns: [t.tenantId, t.versionId], foreignColumns: [formVersions.tenantId, formVersions.id] }),
  foreignKey({ name: "ads_form_publications_lead_form_fk", columns: [t.tenantId, t.leadFormId], foreignColumns: [adsLeadForms.tenantId, adsLeadForms.id] }),
  uniqueIndex("ads_form_publications_lead_form_idx").on(t.tenantId, t.leadFormId),
  check("ads_form_publications_definition", sql`jsonb_typeof(${t.definition}) = 'object' and ${t.definition}->>'kind' = 'crm-form-v1' and ${t.definition} ? 'ads' and octet_length(${t.definition}::text) <= 65536`),
]);
export const adsAudiences = pgTable("ads_audiences", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), externalRef: text("external_ref").notNull(),
  crmSavedViewId: uuid("crm_saved_view_id"), crmManaged: boolean("crm_managed").notNull().default(false),
  kind: text("kind").notNull(), name: text("name").notNull(), sizeEstimate: bigint("size_estimate", { mode: "number" }), status: text("status").notNull().default("ready"),
  spec: jsonb("spec").$type<Record<string, unknown> | null>(), syncedAt: timestamp("synced_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_audiences_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  foreignKey({ name: "ads_audiences_crm_view_fk", columns: [t.tenantId, t.crmSavedViewId], foreignColumns: [crmSavedViews.tenantId, crmSavedViews.id] }),
  uniqueIndex("ads_audiences_ref_idx").on(t.tenantId, t.adAccountId, t.externalRef),
  check("ads_audiences_crm_view_kind", sql`(not ${t.crmManaged} or ${t.kind} = 'customer_list') and (${t.crmSavedViewId} is null or ${t.crmManaged})`),
  check("ads_audiences_shape", sql`${t.kind} in ('custom','lookalike','saved_targeting','website','engagement','customer_list') and length(${t.name}) between 1 and 200 and (${t.spec} is null or pg_column_size(${t.spec}) <= 16384)`),
]);
export const adsRules = pgTable("ads_rules", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), name: text("name").notNull(), level: text("level").notNull(),
  condition: jsonb("condition").$type<Record<string, unknown>>().notNull(), action: text("action").notNull(), enabled: boolean("enabled").notNull().default(false),
  version: integer("version").notNull().default(1), createdBy: text("created_by").notNull().references(() => users.id), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_rules_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  check("ads_rules_shape", sql`length(${t.name}) between 1 and 120 and ${t.level} in ('campaign','adset','ad') and ${t.action} in ('pause','notify') and (${t.action} = 'notify' or not ${t.enabled}) and pg_column_size(${t.condition}) <= 1024`),
]);
export const adsRuleRuns = pgTable("ads_rule_runs", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), ruleId: uuid("rule_id").notNull(), targetLevel: text("target_level").notNull(), targetId: uuid("target_id").notNull(),
  outcome: text("outcome").notNull(), detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}), ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_rule_runs_rule_fk", columns: [t.tenantId, t.ruleId], foreignColumns: [adsRules.tenantId, adsRules.id] }).onDelete("cascade"),
  index("ads_rule_runs_rule_idx").on(t.tenantId, t.ruleId, t.ranAt),
  check("ads_rule_runs_shape", sql`${t.outcome} in ('triggered','skipped','failed','source') and pg_column_size(${t.detail}) <= 2048`),
]);
export const adsAlerts = pgTable("ads_alerts", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), kind: text("kind").notNull(), severity: text("severity").notNull().default("warning"),
  subjectLevel: text("subject_level"), subjectId: uuid("subject_id"), dedupeKey: text("dedupe_key").notNull(), state: text("state").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_alerts_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_alerts_open_idx").on(t.tenantId, t.adAccountId, t.dedupeKey).where(sql`${t.state} = 'open'`),
  check("ads_alerts_shape", sql`${t.kind} in ('ad_rejected','delivery_issue','payment_problem','spend_without_results','budget_capped','connection_lost','sync_failed','account_restricted')
    and ${t.severity} in ('info','warning','critical') and ${t.state} in ('open','resolved','dismissed') and length(${t.dedupeKey}) between 1 and 200`),
]);
// Data model only. No conversion event is ever sent (privacy and consent design is an open founder decision).
export const adsConversionDestinations = pgTable("ads_conversion_destinations", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), externalRef: text("external_ref").notNull(),
  kind: text("kind").notNull().default("pixel"), name: text("name").notNull(), lastEventAt: timestamp("last_event_at", { withTimezone: true }), status: text("status").notNull().default("unknown"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_conversion_destinations_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  uniqueIndex("ads_conversion_destinations_ref_idx").on(t.tenantId, t.adAccountId, t.externalRef),
  check("ads_conversion_destinations_shape", sql`${t.kind} in ('pixel','conversion_api','offline') and length(${t.name}) between 1 and 200 and ${t.status} in ('unknown','active','inactive')`),
]);
export const adsWebhookEvents = pgTable("ads_webhook_events", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), provider: text("provider").notNull(), providerEventId: text("provider_event_id").notNull(),
  eventType: text("event_type").notNull(), externalAccountRef: text("external_account_ref").notNull(), subjectRef: text("subject_ref"), bodyHash: text("body_hash").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(), receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }), uniqueIndex("ads_webhook_events_event_idx").on(t.tenantId, t.provider, t.providerEventId),
  check("ads_webhook_events_shape", sql`length(${t.providerEventId}) between 1 and 200 and length(${t.eventType}) between 1 and 80`),
]);
// Social approvals (migration 0099). Metadata only: ids, statuses, a fingerprint of the draft and a short rejection reason. Never post text.
export const socialApprovalStatuses = ["pending", "approved", "rejected", "withdrawn", "superseded"] as const;
export const socialSelfApprovalModes = ["never", "owner_only", "always"] as const;
export const socialApprovalSettings = pgTable("social_approval_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId), mode: text("mode").$type<"off" | "required">().notNull().default("off"),
  selfApproval: text("self_approval").$type<typeof socialSelfApprovalModes[number]>().notNull().default("owner_only"), version: integer("version").notNull().default(1),
  updatedBy: text("updated_by").references(() => users.id), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("social_approval_settings_shape", sql`${t.mode} in ('off','required') and ${t.selfApproval} in ('never','owner_only','always') and ${t.version} >= 1`)]);
export const socialApprovals = pgTable("social_approvals", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(), draftId: uuid("draft_id"), postId: uuid("post_id"),
  status: text("status").$type<typeof socialApprovalStatuses[number]>().notNull().default("pending"), fingerprint: text("fingerprint").notNull(),
  requestedBy: text("requested_by").notNull().references(() => users.id), requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  decidedBy: text("decided_by").references(() => users.id), decidedAt: timestamp("decided_at", { withTimezone: true }), note: text("note"), version: integer("version").notNull().default(1),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "social_approvals_draft_fk", columns: [t.tenantId, t.draftId], foreignColumns: [socialDrafts.tenantId, socialDrafts.id] }),
  foreignKey({ name: "social_approvals_post_fk", columns: [t.tenantId, t.postId], foreignColumns: [socialPosts.tenantId, socialPosts.id] }),
  uniqueIndex("social_approvals_pending_draft_idx").on(t.tenantId, t.draftId).where(sql`${t.status} = 'pending' and ${t.draftId} is not null`),
  uniqueIndex("social_approvals_pending_post_idx").on(t.tenantId, t.postId).where(sql`${t.status} = 'pending' and ${t.postId} is not null`),
  index("social_approvals_queue_idx").on(t.tenantId, t.status, t.requestedAt),
  check("social_approvals_shape", sql`num_nonnulls(${t.draftId}, ${t.postId}) = 1 and ${t.status} in ('pending','approved','rejected','withdrawn','superseded') and ${t.fingerprint} ~ '^[0-9a-f]{64}$'
    and (${t.note} is null or length(${t.note}) <= 500) and ${t.version} >= 1 and (${t.status} not in ('approved','rejected') or (${t.decidedBy} is not null and ${t.decidedAt} is not null))
    and (${t.status} <> 'rejected' or ${t.note} is not null)`),
]);
export const socialApprovalNotices = pgTable("social_approval_notices", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), recipientUserId: text("recipient_user_id").notNull().references(() => users.id),
  /** Null only for `release_failed` (0368): a disconnected account the provider never confirmed. */
  approvalId: uuid("approval_id"), kind: text("kind").$type<"requested" | "approved" | "rejected" | "release_failed">().notNull(), readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "social_approval_notices_approval_fk", columns: [t.tenantId, t.approvalId], foreignColumns: [socialApprovals.tenantId, socialApprovals.id] }),
  index("social_approval_notices_inbox_idx").on(t.tenantId, t.recipientUserId, t.readAt, t.createdAt),
  check("social_approval_notices_kind", sql`${t.kind} in ('requested','approved','rejected','release_failed') and (${t.kind} = 'release_failed') = (${t.approvalId} is null)`),
]);
/**
 * 0368: an account disconnected here that the provider has not confirmed yet. The database writes a row when a connection is revoked; the posting
 * worker removes the account at the provider and deletes the row. Waits grow with each try; after the last one owners and admins are told.
 */
export const socialReleases = pgTable("social_releases", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  connectionId: uuid("connection_id").notNull(), provider: text("provider").notNull(), externalAccountRef: text("external_account_ref").notNull(),
  credentialEnvelope: jsonb("credential_envelope").$type<Record<string, unknown>>().notNull(),
  tries: integer("tries").notNull().default(0), nextTryAt: timestamp("next_try_at", { withTimezone: true }).notNull().defaultNow(),
  gaveUpAt: timestamp("gave_up_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("social_releases_account_idx").on(t.provider, t.externalAccountRef), index("social_releases_due_idx").on(t.nextTryAt)]);
// Discover controls (0100): owner metadata and the platform review state, one row per listed-or-requested resource. A community's opt-in stays its canonical column;
// a course or product has no such column, so its opt-in lives here. Owners can request and withdraw; only the platform functions approve, reject, suspend or reinstate.
export const discoverControls = pgTable("discover_controls", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }), resourceType: text("resource_type").$type<"community" | "course" | "product">().notNull(),
  resourceId: uuid("resource_id").notNull(), ownerOptIn: boolean("owner_opt_in").notNull().default(false), category: text("category"), language: text("language"),
  reviewState: text("review_state").$type<"not_requested" | "pending" | "approved" | "rejected" | "suspended">().notNull().default("not_requested"), reviewReason: text("review_reason"),
  reviewedBy: text("reviewed_by"), reviewedAt: timestamp("reviewed_at", { withTimezone: true }), reviewedHash: text("reviewed_hash"), currentHash: text("current_hash"),
  version: integer("version").notNull().default(1), updatedBy: text("updated_by").references(() => users.id), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.resourceType, t.resourceId] }), index("discover_controls_review_idx").on(t.reviewState, t.updatedAt),
  check("discover_controls_shape", sql`${t.resourceType} in ('community','course','product') and ${t.reviewState} in ('not_requested','pending','approved','rejected','suspended')
    and (${t.language} is null or ${t.language} ~ '^[a-z]{2,3}$') and (${t.category} is null or ${t.category} in ('discipleship','prayer','worship','bible_study','outreach','missions','youth','family','leadership','service','recovery','other'))
    and (${t.reviewReason} is null or length(${t.reviewReason}) <= 500) and ${t.version} >= 1 and (${t.reviewState} not in ('approved','rejected','suspended') or ${t.reviewedBy} is not null)`)]);
export const discoverMinistryStanding = pgTable("discover_ministry_standing", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId, { onDelete: "cascade" }), suspended: boolean("suspended").notNull().default(false), reason: text("reason"),
  setBy: text("set_by"), setAt: timestamp("set_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("discover_standing_reason", sql`${t.reason} is null or length(${t.reason}) <= 500`)]);
export const discoverReports = pgTable("discover_reports", {
  id: uuid("id").primaryKey().defaultRandom(), resourceType: text("resource_type").notNull(), resourceId: uuid("resource_id").notNull(), tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  reporterId: text("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }), reason: text("reason").notNull(), note: text("note"), status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), resolvedBy: text("resolved_by"), resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [uniqueIndex("discover_reports_open_idx").on(t.reporterId, t.resourceType, t.resourceId).where(sql`${t.status} = 'open'`), index("discover_reports_queue_idx").on(t.status, t.createdAt),
  check("discover_reports_shape", sql`${t.resourceType} in ('community','course','product') and ${t.reason} in ('spam','inappropriate','misleading','impersonation','other') and ${t.status} in ('open','reviewed','dismissed') and (${t.note} is null or length(${t.note}) <= 500)`)]);
// 0190: a signed-in person's saved Discover listings (founder, 4 Dec 2026). Only the person reads and writes their own rows; a save shows only
// while the listing is publicly listed (discover_search applies the visibility rule). Exported and erased with the account.
export const discoverSaves = pgTable("discover_saves", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), resourceType: text("resource_type").notNull(), resourceId: uuid("resource_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.resourceType, t.resourceId] }), index("discover_saves_user_idx").on(t.userId, t.createdAt),
  check("discover_saves_type", sql`${t.resourceType} in ('community','course','product')`)]);
export const discoverReviewEvents = pgTable("discover_review_events", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }), resourceType: text("resource_type").notNull(), resourceId: uuid("resource_id").notNull(),
  decision: text("decision").notNull(), reason: text("reason"), reviewer: text("reviewer").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("discover_review_events_resource_idx").on(t.tenantId, t.resourceType, t.resourceId, t.createdAt),
  check("discover_review_events_shape", sql`${t.decision} in ('approve','reject','suspend','reinstate','standing_suspend','standing_restore') and (${t.reason} is null or length(${t.reason}) <= 500)`)]);

// 0104. Customer-list audience uploads: counts only. The hashed identifiers are sent to the provider and never stored here, and nothing in this table references a person.
export const adsAudienceUploads = pgTable("ads_audience_uploads", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), audienceId: uuid("audience_id").notNull(), idempotencyKey: uuid("idempotency_key").notNull(),
  status: text("status").notNull().default("pending"), eligible: integer("eligible").notNull().default(0), excluded: jsonb("excluded").$type<Record<string, number>>().notNull().default({}), sent: integer("sent").notNull().default(0),
  attemptId: uuid("attempt_id"), errorCode: text("error_code"), requestedBy: text("requested_by").notNull().references(() => users.id), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_audience_uploads_account_fk", columns: [t.tenantId, t.adAccountId], foreignColumns: [adsAccounts.tenantId, adsAccounts.id] }),
  foreignKey({ name: "ads_audience_uploads_audience_fk", columns: [t.tenantId, t.audienceId], foreignColumns: [adsAudiences.tenantId, adsAudiences.id] }),
  uniqueIndex("ads_audience_uploads_key_idx").on(t.tenantId, t.idempotencyKey),
  check("ads_audience_uploads_shape", sql`${t.status} in ('pending','sent','failed','ambiguous') and ${t.eligible} >= 0 and ${t.sent} >= 0 and pg_column_size(${t.excluded}) <= 2048`)]);
// 0104. Conversion events sent to a pixel destination. One row per event digest; the digest is a one-way hash, so the row cannot be traced back to a person.
export const adsConversionSends = pgTable("ads_conversion_sends", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), adAccountId: uuid("ad_account_id").notNull(), destinationId: uuid("destination_id").notNull(), eventName: text("event_name").notNull(),
  eventDigest: text("event_digest").notNull(), status: text("status").notNull().default("pending"), idempotencyKey: uuid("idempotency_key").notNull(), requestedBy: text("requested_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "ads_conversion_sends_destination_fk", columns: [t.tenantId, t.destinationId], foreignColumns: [adsConversionDestinations.tenantId, adsConversionDestinations.id] }),
  uniqueIndex("ads_conversion_sends_event_idx").on(t.tenantId, t.destinationId, t.eventDigest),
  check("ads_conversion_sends_shape", sql`${t.status} in ('pending','sent','failed','ambiguous') and length(${t.eventName}) between 1 and 60 and ${t.eventDigest} ~ '^[0-9a-f]{64}$'`)]);
// C21 follow-up (0101). A departure record: when an active member left, was removed or banned, and (for a voluntary leave) why. The reason is a fixed list plus short
// optional text. Written only by the membership trigger; read by owners and admins; deleted with the person (cascade).
export const communityLeaveReasons = ["moved_away", "too_busy", "not_relevant", "too_many_notifications", "content_quality", "privacy", "other"] as const;
export const communityExits = pgTable("community_exits", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), kind: text("kind").$type<"left" | "removed" | "banned">().notNull(),
  joinedAt: timestamp("joined_at", { withTimezone: true }), leftAt: timestamp("left_at", { withTimezone: true }).notNull().defaultNow(),
  reason: text("reason").$type<typeof communityLeaveReasons[number]>(), otherText: text("other_text"),
}, (t) => [foreignKey({ name: "community_exits_community_fk", columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_exits_period_idx").on(t.tenantId, t.communityId, t.leftAt), index("community_exits_user_idx").on(t.userId),
  check("community_exits_shape", sql`${t.kind} in ('left','removed','banned') and (${t.reason} is null or (${t.kind} = 'left' and ${t.reason} in ('moved_away','too_busy','not_relevant','too_many_notifications','content_quality','privacy','other')))
    and (${t.otherText} is null or (${t.reason} = 'other' and length(btrim(${t.otherText})) between 1 and 200))`)]);
// Anonymous page-visit and join-click counters, one row per community, day and kind. No cookie, address, user or session is stored.
export const communityDailyCounts = pgTable("community_daily_counts", {
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(), day: date("day").notNull(), kind: text("kind").$type<"visit" | "join_click">().notNull(), n: integer("n").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.tenantId, t.communityId, t.day, t.kind] }),
  foreignKey({ name: "community_daily_counts_community_fk", columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("community_daily_counts_shape", sql`${t.kind} in ('visit','join_click') and ${t.n} between 0 and 2147483000`)]);

// Harvest staff (0103). A person who works for Harvest, not for a ministry. Rows are written only by the grant and revoke functions, which run from an ops script as the migration owner:
// there is no self-serve path and no application role can read or write these tables. Staff reach only Discover review data, through definer functions that check this table.
export const platformStaffRoles = ["owner", "admin", "helper"] as const;
export const platformStaff = pgTable("platform_staff", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }), role: text("role").$type<typeof platformStaffRoles[number]>().notNull(), grantedBy: text("granted_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), revokedAt: timestamp("revoked_at", { withTimezone: true }),
  /** 0406: set by a reset. Setting up again then needs the owner's one-time link as well as a new sign-in. */
  setupTokenHash: text("setup_token_hash"), setupExpiresAt: timestamp("setup_expires_at", { withTimezone: true }),
}, (t) => [check("platform_staff_shape", sql`${t.role} in ('owner','admin','helper') and length(${t.grantedBy}) between 1 and 200`)]);
/** 0374: one month of the first week totals, already suppressed. Written once by `platform_first_week_totals` and never changed; no application grant. */
export const platformFirstWeekMonths = pgTable("platform_first_week_months", {
  month: date("month").primaryKey(), totals: jsonb("totals").notNull(), countedAt: timestamp("counted_at", { withTimezone: true }).notNull().defaultNow(),
});

/** 0405: the second check of Harvest staff (docs/decisions/2026-12-25-harvest-team-area.md). Written only by definer functions; no application grant. */
export const platformSecondChecks = pgTable("platform_second_checks", {
  sessionId: text("session_id").primaryKey().references(() => sessions.id, { onDelete: "cascade" }), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  method: text("method").notNull(), checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("platform_second_checks_user_idx").on(t.userId), check("platform_second_checks_shape", sql`${t.method} in ('passkey','authenticator','recovery','setup')`)]);
export const platformPasskeys = pgTable("platform_passkeys", {
  credentialId: text("credential_id").primaryKey(), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), publicKey: text("public_key").notNull(),
  counter: bigint("counter", { mode: "number" }).notNull().default(0), transports: jsonb("transports").notNull().default([]), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("platform_passkeys_user_idx").on(t.userId), check("platform_passkeys_shape", sql`length(${t.credentialId}) between 1 and 1400 and length(${t.publicKey}) between 1 and 2000`)]);
export const platformAuthenticators = pgTable("platform_authenticators", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }), secret: text("secret").notNull(), lastStep: bigint("last_step", { mode: "number" }).notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("platform_authenticators_shape", sql`length(${t.secret}) between 1 and 500`)]);
export const platformRecoveryCodes = pgTable("platform_recovery_codes", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), codeHash: text("code_hash").notNull(), usedAt: timestamp("used_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.userId, t.codeHash] })]);
export const platformChallenges = pgTable("platform_challenges", {
  sessionId: text("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }), purpose: text("purpose").notNull(), challenge: text("challenge").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [primaryKey({ columns: [t.sessionId, t.purpose] }), check("platform_challenges_shape", sql`${t.purpose} in ('setup','check') and length(${t.challenge}) between 1 and 500`)]);
export const platformCheckAttempts = pgTable("platform_check_attempts", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }), failures: integer("failures").notNull().default(0), locks: integer("locks").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
});

/** 0406: an owner's invitation to the Harvest team. Only the hash of the link's token is kept; 7 days, one use, for one verified address. The row goes when used or taken back. */
export const platformInvitations = pgTable("platform_invitations", {
  id: uuid("id").primaryKey().defaultRandom(), email: text("email").notNull(), role: text("role").$type<typeof platformStaffRoles[number]>().notNull(), tokenHash: text("token_hash").notNull().unique(),
  invitedBy: text("invited_by").notNull().references(() => users.id, { onDelete: "cascade" }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("platform_invitations_email_idx").on(t.email), check("platform_invitations_shape", sql`${t.role} in ('owner','admin','helper') and length(${t.email}) between 3 and 320 and ${t.email} = lower(${t.email})`)]);

export const platformStaffAudit = pgTable("platform_staff_audit", {
  id: uuid("id").primaryKey().defaultRandom(), actorId: text("actor_id").notNull(), action: text("action").notNull(), targetType: text("target_type"), targetId: text("target_id"),
  tenantId: uuid("tenant_id"), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("retention_platform_audit_expiry").on(t.createdAt, t.id), index("platform_staff_audit_actor_idx").on(t.actorId, t.createdAt), check("platform_staff_audit_shape", sql`length(${t.action}) between 1 and 80`)]);

// Per-feature access (0113). A collaborator (role_id 'collaborator') holds exactly the areas listed here, each at 'view' or 'manage'. Rows are written only by
// public.workspace_access_change and public.workspace_invitation_accept (the application role has SELECT only); public.access_role reads them for every module check.
export const workspaceMemberAccess = pgTable("workspace_member_access", {
  tenantId: uuid("tenant_id").notNull(), userId: text("user_id").notNull(), area: text("area").$type<AccessArea>().notNull(), level: text("level").$type<AccessLevel>().notNull(),
  grantedBy: text("granted_by").notNull().references(() => users.id), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.userId, t.area] }),
  foreignKey({ name: "workspace_member_access_member_fk", columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  check("workspace_member_access_area", sql`${t.area} in ('crm','giving','campaigns','communities','catalog','social','newsletter','website','office','connect','settings','volunteers','tasks')`),
  check("workspace_member_access_level", sql`${t.level} in ('view','manage')`)]);
// An invitation carries the intended role and area set; nothing is added until the invited account accepts. Only the hash of the token is stored.
export const workspaceInvitationRoles = ["admin", "member", "viewer", "collaborator", "guest"] as const;
export const workspaceInvitations = pgTable("workspace_invitations", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  email: text("email").notNull(), role: text("role").$type<typeof workspaceInvitationRoles[number]>().notNull(), grants: jsonb("grants").$type<AccessGrants>().notNull().default({}),
  canManageAdmins: boolean("can_manage_admins").notNull().default(false),
  tokenHash: text("token_hash").notNull(), status: text("status").$type<"pending" | "accepted" | "revoked" | "declined">().notNull().default("pending"),
  createdBy: text("created_by").notNull().references(() => users.id), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull().default(sql`now() + interval '14 days'`),
  respondedAt: timestamp("responded_at", { withTimezone: true }), acceptedBy: text("accepted_by").references(() => users.id),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }), unique("workspace_invitations_token_hash_unique").on(t.tokenHash),
  uniqueIndex("workspace_invitations_open_idx").on(t.tenantId, t.email).where(sql`${t.status} = 'pending'`),
  index("workspace_invitations_tenant_idx").on(t.tenantId, t.status, t.createdAt),
  check("workspace_invitation_role", sql`${t.role} in ('admin','member','viewer','collaborator','guest')`),
  check("workspace_invitation_grants", sql`jsonb_typeof(${t.grants}) = 'object' and (${t.role} = 'collaborator' or ${t.grants} = '{}'::jsonb)`),
  check("workspace_invitation_admins_flag", sql`${t.canManageAdmins} = false or ${t.role} = 'admin'`),
  check("workspace_invitation_email", sql`${t.email} = lower(btrim(${t.email})) and length(${t.email}) between 3 and 320`),
  check("workspace_invitation_token", sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`),
  check("workspace_invitation_status", sql`${t.status} in ('pending','accepted','revoked','declined') and ((${t.status} = 'pending') = (${t.respondedAt} is null)) and ((${t.status} = 'accepted') = (${t.acceptedBy} is not null))`),
  check("workspace_invitation_expiry", sql`${t.expiresAt} = ${t.createdAt} + interval '14 days'`)]);

// Ways to give (CW-10, migration 0119): the ministry's own giving accounts, in order. Owners and admins (and a collaborator with Giving at manage) manage them through
// the app role; visitors see only enabled methods, through public.giving_public_methods and public.bio_public_giving. Harvest processes no payment.
export const givingMethods = pgTable("giving_methods", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId), id: uuid("id").notNull().defaultRandom(),
  position: integer("position").notNull(),
  kind: text("kind").$type<import("../lib/ways-to-give").GivingKind>().notNull(), label: text("label").notNull(),
  url: text("url"), handle: text("handle"), iban: text("iban"), bic: text("bic"), accountHolder: text("account_holder"), note: text("note"),
  enabled: boolean("enabled").notNull().default(false), version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }), index("giving_methods_order_idx").on(t.tenantId, t.position, t.id),
  // GoFundMe and Donorbox are TEMPORARY: remove them once a payment provider is added (founder decision 26 Nov).
  check("giving_methods_kind", sql`${t.kind} in ('paypal','wise','venmo','zelle','revolut','cash_app','bank_transfer','gofundme','donorbox','givebutter','tithely','pushpay','planning_center','subsplash','givelify','zeffy','every_org','justgiving','patreon','ko_fi','buy_me_a_coffee')`),
  check("giving_methods_label", sql`length(btrim(${t.label})) between 1 and 60 and ${t.label} = btrim(${t.label})`),
  check("giving_methods_position", sql`${t.position} between 0 and 1000`),
  check("giving_methods_url", sql`${t.url} is null or (${t.url} ~ '^https://[^/@:\\s]+(/[^\\s]*)?$' and length(${t.url}) <= 2048)`),
  check("giving_methods_lengths", sql`coalesce(length(${t.handle}), 0) <= 64 and coalesce(length(${t.accountHolder}), 0) <= 100 and coalesce(length(${t.note}), 0) <= 140`),
  check("giving_methods_url_host", sql`public.giving_url_allowed(${t.kind}, ${t.url})`),
  check("giving_methods_iban", sql`${t.iban} is null or public.giving_iban_valid(${t.iban})`),
  check("giving_methods_bic", sql`${t.bic} is null or ${t.bic} ~ '^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$'`),
  check("giving_methods_shape", sql`case
    when ${t.kind} = 'bank_transfer' then ${t.iban} is not null and ${t.accountHolder} is not null and ${t.url} is null and ${t.handle} is null
    when ${t.kind} = 'zelle' then ${t.handle} is not null and ${t.url} is null and ${t.iban} is null and ${t.bic} is null
    when ${t.kind} in ('venmo','revolut','cash_app') then (${t.url} is null) <> (${t.handle} is null) and ${t.iban} is null and ${t.bic} is null and ${t.accountHolder} is null
    else ${t.url} is not null and ${t.handle} is null and ${t.iban} is null and ${t.bic} is null and ${t.accountHolder} is null end`)]);
// Harvest staff takedown of a ministry's public giving details (CW-10). Written only by the staff definers; owners and admins read their own row. While hidden,
// public.giving_public_methods returns nothing for the ministry.
export const givingStanding = pgTable("giving_standing", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId), hidden: boolean("hidden").notNull(), reason: text("reason"),
  changedBy: text("changed_by").notNull().references(() => users.id), changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("giving_standing_reason", sql`${t.reason} is null or length(${t.reason}) between 1 and 500`), check("giving_standing_hidden_reason", sql`not ${t.hidden} or ${t.reason} is not null`)]);
// A visitor's report of a page showing Ways to give. No account, no address, no visitor key: only what the visitor typed and where it was shown.
export const givingReports = pgTable("giving_reports", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  page: text("page").notNull(), ref: text("ref").notNull(), reason: text("reason").notNull(), note: text("note"),
  status: text("status").$type<"open" | "reviewed" | "dismissed">().notNull().default("open"),
  resolvedBy: text("resolved_by").references(() => users.id), resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("giving_reports_open_idx").on(t.status, t.createdAt), index("giving_reports_tenant_idx").on(t.tenantId, t.createdAt),
  check("giving_reports_page", sql`${t.page} in ('bio', 'give')`), check("giving_reports_ref", sql`length(${t.ref}) between 1 and 64`),
  check("giving_reports_reason", sql`${t.reason} in ('impersonation','scam','wrong_details','inappropriate','other')`),
  check("giving_reports_note", sql`${t.note} is null or length(${t.note}) between 1 and 500`),
  check("giving_reports_status", sql`${t.status} in ('open','reviewed','dismissed') and ((${t.status} = 'open') = (${t.resolvedAt} is null))`)]);
// One-minute report counters (the hashed visitor key lives here only, as on the link-in-bio click and message buckets).
export const givingReportQuotas = pgTable("giving_report_quotas", {
  scope: text("scope").notNull(), minute: timestamp("minute", { withTimezone: true }).notNull(), attempts: integer("attempts").notNull(),
}, (t) => [primaryKey({ columns: [t.scope, t.minute] }), index("giving_report_quota_expiry_idx").on(t.minute)]);

// Harvest staff takedown of a community, a forum post or a reply (founder, 27 Nov: like the giving takedown). Reports go to Harvest, not to the
// community's own hosts. No account, address or visitor key is stored with a report; staff admins hide and restore, every action is audited.
export const communityHarvestReports = pgTable("community_harvest_reports", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  targetType: text("target_type").$type<"community" | "post" | "comment">().notNull(), targetId: uuid("target_id").notNull(),
  reason: text("reason").notNull(), note: text("note"),
  status: text("status").$type<"open" | "reviewed" | "dismissed">().notNull().default("open"),
  resolvedBy: text("resolved_by").references(() => users.id), resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_harvest_reports_open_idx").on(t.status, t.createdAt), index("community_harvest_reports_target_idx").on(t.targetType, t.targetId),
  check("community_harvest_reports_target", sql`${t.targetType} in ('community', 'post', 'comment') and (${t.targetType} <> 'community' or ${t.targetId} = ${t.communityId})`),
  check("community_harvest_reports_reason", sql`${t.reason} in ('spam','harassment','inappropriate','impersonation','scam','other')`),
  check("community_harvest_reports_note", sql`${t.note} is null or length(${t.note}) between 1 and 500`),
  check("community_harvest_reports_status", sql`${t.status} in ('open','reviewed','dismissed') and ((${t.status} = 'open') = (${t.resolvedAt} is null))`)]);
// What Harvest staff hid (and restored). One row per target; `hidden` false keeps the last restore on record.
export const communityTakedowns = pgTable("community_takedowns", {
  targetType: text("target_type").$type<"community" | "post" | "comment">().notNull(), targetId: uuid("target_id").notNull(),
  tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  hidden: boolean("hidden").notNull(), reason: text("reason"),
  changedBy: text("changed_by").notNull().references(() => users.id), changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.targetType, t.targetId] }),
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  index("community_takedowns_target_idx").on(t.targetId),
  check("community_takedowns_target", sql`${t.targetType} in ('community', 'post', 'comment') and (${t.targetType} <> 'community' or ${t.targetId} = ${t.communityId})`),
  check("community_takedowns_reason", sql`${t.reason} is null or length(${t.reason}) between 1 and 500`),
  check("community_takedowns_hidden_reason", sql`not ${t.hidden} or ${t.reason} is not null`)]);
// A ministry's request that Harvest review a paused community (founder, 27 Nov): a short message, one open at a time, rate limited in the database.
export const communityTakedownAppeals = pgTable("community_takedown_appeals", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull(), communityId: uuid("community_id").notNull(),
  message: text("message").notNull(), status: text("status").$type<"open" | "declined" | "restored">().notNull().default("open"),
  // The appeal outlives an account deletion (set null), like the report it answers.
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }), decidedAt: timestamp("decided_at", { withTimezone: true }),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  uniqueIndex("community_takedown_appeals_open_idx").on(t.communityId).where(sql`${t.status} = 'open'`),
  index("community_takedown_appeals_recent_idx").on(t.communityId, t.createdAt),
  check("community_takedown_appeals_message", sql`length(${t.message}) between 1 and 1000`),
  check("community_takedown_appeals_status", sql`${t.status} in ('open','declined','restored') and ((${t.status} = 'open') = (${t.decidedAt} is null))`)]);
// One-minute report counters for Harvest reports (the hashed visitor key lives here only, purged after two minutes).
export const communityHarvestReportQuotas = pgTable("community_harvest_report_quotas", {
  scope: text("scope").notNull(), minute: timestamp("minute", { withTimezone: true }).notNull(), attempts: integer("attempts").notNull(),
}, (t) => [primaryKey({ columns: [t.scope, t.minute] }), index("community_harvest_report_quota_expiry_idx").on(t.minute)]);

// Fundraising pledge campaigns (docs/superpowers/specs/2026-11-17-fundraising-pledge-campaigns-design.md). Record keeping only: Harvest moves no money.
// Pledges are intentions; the append-only ledger holds gifts the ministry says it confirmed outside Harvest. Money is integer cents in one currency
// per campaign. The composite (tenant, id, currency) key makes every pledge and ledger row carry the campaign's currency, and refuses a currency change
// once any exists. Supporter identity lives in mutable rows (pledges, giving_contact_links), never in the immutable ledger.
export const fundraisingCampaigns = pgTable("fundraising_campaigns", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id"),
  title: text("title").notNull(), summary: text("summary"),
  status: text("status").$type<"draft" | "published" | "closed" | "archived">().notNull().default("draft"),
  goalCents: bigint("goal_cents", { mode: "bigint" }).notNull(), currency: text("currency").notNull(),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  idempotencyKey: text("idempotency_key").notNull(), fingerprint: text("fingerprint").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }), closedAt: timestamp("closed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  unique("fundraising_campaigns_currency_key").on(t.tenantId, t.id, t.currency),
  uniqueIndex("fundraising_campaigns_idempotency_idx").on(t.tenantId, t.idempotencyKey),
  index("fundraising_campaigns_created_idx").on(t.tenantId, t.createdAt, t.id),
  // One live fundraiser per outreach campaign, so the campaign page shows one goal and one raised figure.
  uniqueIndex("fundraising_campaigns_campaign_idx").on(t.tenantId, t.campaignId).where(sql`${t.campaignId} is not null and ${t.status} <> 'archived'`),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  check("fundraising_title", sql`length(btrim(${t.title})) between 1 and 200 and ${t.title} = btrim(${t.title})`),
  check("fundraising_summary", sql`length(${t.summary}) <= 2000`),
  check("fundraising_status", sql`${t.status} in ('draft', 'published', 'closed', 'archived')`),
  check("fundraising_goal", sql`${t.goalCents} between 1 and 1000000000000`),
  check("fundraising_currency", sql`${t.currency} in ('USD','EUR','GBP','CAD','AUD','NZD','CHF','ZAR','BRL','MXN','INR','PHP','KES','NGN','GHS','RON')`),
  check("fundraising_version", sql`${t.version} >= 1`),
  check("fundraising_idempotency_key", sql`length(${t.idempotencyKey}) between 1 and 200 and ${t.idempotencyKey} ~ '^[A-Za-z0-9._:-]+$'`)]);

export const fundraisingPledges = pgTable("fundraising_pledges", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), fundraisingId: uuid("fundraising_id").notNull(),
  amountCents: bigint("amount_cents", { mode: "bigint" }).notNull(), currency: text("currency").notNull(),
  contactId: uuid("contact_id"), supporterName: text("supporter_name"), supporterContact: text("supporter_contact"),
  status: text("status").$type<"pending" | "accepted" | "cancelled">().notNull().default("pending"),
  expectedOn: date("expected_on"), source: text("source").$type<"staff">().notNull().default("staff"),
  version: integer("version").notNull().default(1), createdBy: text("created_by").notNull().references(() => users.id),
  idempotencyKey: text("idempotency_key").notNull(), fingerprint: text("fingerprint").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  unique("fundraising_pledges_campaign_key").on(t.tenantId, t.id, t.fundraisingId),
  uniqueIndex("fundraising_pledges_idempotency_idx").on(t.tenantId, t.idempotencyKey),
  index("fundraising_pledges_campaign_idx").on(t.tenantId, t.fundraisingId, t.createdAt, t.id),
  // CRM inactivity review (0175): a pledge is activity for its person.
  index("fundraising_pledges_contact_idx").on(t.tenantId, t.contactId).where(sql`${t.contactId} is not null`),
  foreignKey({ columns: [t.tenantId, t.fundraisingId, t.currency], foreignColumns: [fundraisingCampaigns.tenantId, fundraisingCampaigns.id, fundraisingCampaigns.currency] }),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  check("fundraising_pledge_amount", sql`${t.amountCents} between 1 and 1000000000000`),
  check("fundraising_pledge_status", sql`${t.status} in ('pending', 'accepted', 'cancelled')`),
  check("fundraising_pledge_source", sql`${t.source} in ('staff')`),
  check("fundraising_pledge_name", sql`length(btrim(${t.supporterName})) between 1 and 120`),
  check("fundraising_pledge_contact", sql`length(btrim(${t.supporterContact})) between 1 and 200`),
  check("fundraising_pledge_version", sql`${t.version} >= 1`),
  check("fundraising_pledge_idempotency_key", sql`length(${t.idempotencyKey}) between 1 and 200 and ${t.idempotencyKey} ~ '^[A-Za-z0-9._:-]+$'`)]);

export const givingLedgerEntries = pgTable("giving_ledger_entries", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), fundraisingId: uuid("fundraising_id"),
  campaignId: uuid("campaign_id"), fundName: text("fund_name"),
  pledgeId: uuid("pledge_id"),
  amountCents: bigint("amount_cents", { mode: "bigint" }).notNull(), currency: text("currency").notNull(),
  kind: text("kind").$type<"gift" | "reversal">().notNull(), correctionOf: uuid("correction_of"),
  reason: text("reason").$type<"entered_in_error" | "wrong_amount" | "wrong_campaign" | "other" | "refunded">(),
  giftDate: date("gift_date").notNull(),
  // Free text for now ("Bank transfer", "Cash"); a later "Ways to give" method id can sit beside it.
  methodLabel: text("method_label"), reference: text("reference"),
  confirmedBy: text("confirmed_by").notNull().references(() => users.id),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
  idempotencyKey: text("idempotency_key").notNull(), fingerprint: text("fingerprint").notNull(),
  statementFingerprint: text("statement_fingerprint"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("giving_ledger_idempotency_idx").on(t.tenantId, t.idempotencyKey),
  uniqueIndex("giving_ledger_statement_fingerprint_idx").on(t.tenantId, t.statementFingerprint).where(sql`${t.statementFingerprint} is not null`),
  uniqueIndex("giving_ledger_one_reversal_idx").on(t.tenantId, t.correctionOf).where(sql`${t.kind} = 'reversal'`),
  uniqueIndex("giving_ledger_one_replacement_idx").on(t.tenantId, t.correctionOf).where(sql`${t.kind} = 'gift' and ${t.correctionOf} is not null`),
  index("giving_ledger_campaign_idx").on(t.tenantId, t.fundraisingId, t.confirmedAt, t.id),
  index("giving_ledger_pledge_idx").on(t.tenantId, t.pledgeId),
  foreignKey({ columns: [t.tenantId, t.fundraisingId, t.currency], foreignColumns: [fundraisingCampaigns.tenantId, fundraisingCampaigns.id, fundraisingCampaigns.currency] }),
  foreignKey({ columns: [t.tenantId, t.pledgeId, t.fundraisingId], foreignColumns: [fundraisingPledges.tenantId, fundraisingPledges.id, fundraisingPledges.fundraisingId] }),
  foreignKey({ columns: [t.tenantId, t.correctionOf], foreignColumns: [t.tenantId, t.id] }),
  foreignKey({ name: "giving_ledger_outreach_fk", columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  check("giving_ledger_destination", sql`(${t.fundraisingId} is null and ${t.pledgeId} is null and num_nonnulls(${t.campaignId}, ${t.fundName}) <= 1)
    or (${t.fundraisingId} is not null and ${t.campaignId} is null and ${t.fundName} is null)`),
  check("giving_ledger_currency", sql`${t.currency} in ('USD','EUR','GBP','CAD','AUD','NZD','CHF','ZAR','BRL','MXN','INR','PHP','KES','NGN','GHS','RON')`),
  check("giving_ledger_fund_name", sql`length(btrim(${t.fundName})) between 1 and 120`),
  check("giving_ledger_kind", sql`${t.kind} in ('gift', 'reversal')`),
  check("giving_ledger_amount", sql`(${t.kind} = 'gift' and ${t.amountCents} between 1 and 1000000000000) or (${t.kind} = 'reversal' and ${t.amountCents} between -1000000000000 and -1)`),
  check("giving_ledger_correction", sql`(${t.kind} = 'reversal') = (${t.reason} is not null) and (${t.kind} = 'gift' or ${t.correctionOf} is not null)`),
  check("giving_ledger_reason", sql`${t.reason} in ('entered_in_error', 'wrong_amount', 'wrong_campaign', 'other', 'refunded')`),
  check("giving_ledger_method", sql`length(btrim(${t.methodLabel})) between 1 and 80`),
  check("giving_ledger_reference", sql`length(btrim(${t.reference})) between 1 and 120`),
  check("giving_ledger_statement_gift", sql`${t.statementFingerprint} is null or (${t.kind} = 'gift' and ${t.correctionOf} is null and ${t.statementFingerprint} ~ '^[0-9a-f]{64}$')`),
  check("giving_ledger_idempotency_key", sql`length(${t.idempotencyKey}) between 1 and 200 and ${t.idempotencyKey} ~ '^[A-Za-z0-9._:-]+$'`)]);

export const givingStatementMappings = pgTable("giving_statement_mappings", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  layout: text("layout").notNull(),
  mapping: jsonb("mapping").notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.layout] })]);

export const givingStatementRows = pgTable("giving_statement_rows", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  id: uuid("id").notNull().defaultRandom(),
  giftDate: date("gift_date"),
  amountCents: bigint("amount_cents", { mode: "bigint" }),
  currency: text("currency"),
  reference: text("reference"),
  counterpartyName: text("counterparty_name"),
  fingerprint: text("fingerprint"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  giftId: uuid("gift_id"),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "giving_statement_row_gift_fk", columns: [t.tenantId, t.giftId], foreignColumns: [givingLedgerEntries.tenantId, givingLedgerEntries.id] }),
  uniqueIndex("giving_statement_row_pending_idx").on(t.tenantId, t.fingerprint).where(sql`${t.fingerprint} is not null`),
  index("giving_statement_row_expiry_idx").on(t.expiresAt, t.tenantId, t.id).where(sql`${t.expiresAt} is not null`),
  index("giving_statement_row_review_idx").on(t.tenantId, t.expiresAt, t.id),
  check("giving_statement_row_payload", sql`(${t.giftId} is null and num_nonnulls(${t.giftDate}, ${t.amountCents}, ${t.currency}, ${t.fingerprint}, ${t.expiresAt}) = 5
    and ${t.amountCents} between 1 and 1000000000000 and ${t.fingerprint} ~ '^[0-9a-f]{64}$') or
    (${t.giftId} is not null and num_nonnulls(${t.giftDate}, ${t.amountCents}, ${t.currency}, ${t.reference}, ${t.counterpartyName}, ${t.fingerprint}, ${t.expiresAt}) = 0)`),
]);

// Who a gift came from, when it was not recorded against a pledge. Detachable: erasing or unlinking removes this row and never touches the money.
export const givingContactLinks = pgTable("giving_contact_links", {
  tenantId: uuid("tenant_id").notNull(), entryId: uuid("entry_id").notNull(),
  contactId: uuid("contact_id"), supporterName: text("supporter_name"),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.entryId] }),
  index("giving_contact_links_contact_idx").on(t.tenantId, t.contactId),
  foreignKey({ columns: [t.tenantId, t.entryId], foreignColumns: [givingLedgerEntries.tenantId, givingLedgerEntries.id] }),
  // No cascade: erasure and merge handle links in giving_contact_before_rekey and merge_contacts_scoped, so attribution never disappears silently.
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }),
  check("giving_contact_link_name", sql`length(btrim(${t.supporterName})) between 1 and 120`),
  check("giving_contact_link_some", sql`${t.contactId} is not null or ${t.supporterName} is not null`)]);

export const givingReceiptSettings = pgTable("giving_receipt_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId),
  footer: text("footer").notNull().default(""),
  lastNumber: bigint("last_number", { mode: "bigint" }).notNull().default(sql`0`),
}, (t) => [check("giving_receipt_footer", sql`length(${t.footer}) <= 1000`)]);

export const givingReceiptNumbers = pgTable("giving_receipt_numbers", {
  tenantId: uuid("tenant_id").notNull().references(() => givingReceiptSettings.tenantId),
  number: bigint("number", { mode: "bigint" }).notNull(),
  entryId: uuid("entry_id"),
  contactId: uuid("contact_id"),
  year: integer("year"),
  currency: text("currency"),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.number] }),
  uniqueIndex("giving_receipt_entry_idx").on(t.tenantId, t.entryId),
  uniqueIndex("giving_receipt_statement_idx").on(t.tenantId, t.contactId, t.year, t.currency),
  foreignKey({ name: "giving_receipt_entry_fk", columns: [t.tenantId, t.entryId], foreignColumns: [givingLedgerEntries.tenantId, givingLedgerEntries.id] }),
  foreignKey({ name: "giving_receipt_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  check("giving_receipt_subject", sql`num_nonnulls(${t.entryId}, ${t.contactId}) = 1 and (${t.year} is not null) = (${t.contactId} is not null) and (${t.currency} is not null) = (${t.contactId} is not null)`),
]);

export const givingRecurrences = pgTable("giving_recurrences", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  contactId: uuid("contact_id"),
  supporterName: text("supporter_name"),
  amountCents: bigint("amount_cents", { mode: "bigint" }).notNull(),
  currency: text("currency").notNull(),
  frequency: text("frequency", { enum: ["weekly", "monthly", "quarterly", "yearly"] }).notNull(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on"),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "giving_recurrence_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  index("giving_recurrence_contact_idx").on(t.tenantId, t.contactId),
  check("giving_recurrence_subject", sql`num_nonnulls(${t.contactId}, ${t.supporterName}) = 1 and (${t.supporterName} is null or length(btrim(${t.supporterName})) between 1 and 120)`),
  check("giving_recurrence_schedule", sql`${t.frequency} in ('weekly','monthly','quarterly','yearly') and ${t.startsOn} >= date '1900-01-01' and (${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn})`),
  check("giving_recurrence_amount", sql`${t.amountCents} between 1 and 1000000000000 and ${t.currency} in ('USD','EUR','GBP','CAD','AUD','NZD','CHF','ZAR','BRL','MXN','INR','PHP','KES','NGN','GHS','RON')`),
]);

export const givingReminders = pgTable("giving_reminders", {
  tenantId: uuid("tenant_id").notNull(),
  recurrenceId: uuid("recurrence_id").notNull(),
  dueOn: date("due_on").notNull(),
  recipientUserId: text("recipient_user_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp("read_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.recurrenceId, t.dueOn, t.recipientUserId] }),
  foreignKey({ name: "giving_reminder_recurrence_fk", columns: [t.tenantId, t.recurrenceId], foreignColumns: [givingRecurrences.tenantId, givingRecurrences.id] }).onDelete("cascade"),
  foreignKey({ name: "giving_reminder_member_fk", columns: [t.tenantId, t.recipientUserId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  index("giving_reminder_inbox_idx").on(t.tenantId, t.recipientUserId, t.createdAt),
]);

// Public fundraising page (/give/<slug>, founder 26 Nov). One page per fundraiser; the slug is global and fixed once the fundraiser leaves draft. Visitors read
// it only through give_public_page and its siblings, which return an allow-listed answer for a published fundraiser and never a name, pledge or gift row.
export const fundraisingPages = pgTable("fundraising_pages", {
  tenantId: uuid("tenant_id").notNull(), fundraisingId: uuid("fundraising_id").notNull(),
  slug: text("slug").notNull(), description: text("description"),
  coverFileId: uuid("cover_file_id").references((): AnyPgColumn => fundraisingFiles.id, { onDelete: "set null" }),
  showAmount: boolean("show_amount").notNull().default(true),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.fundraisingId] }),
  foreignKey({ columns: [t.tenantId, t.fundraisingId], foreignColumns: [fundraisingCampaigns.tenantId, fundraisingCampaigns.id] }),
  uniqueIndex("fundraising_pages_slug_idx").on(t.slug),
  check("fundraising_page_slug", sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$' and ${t.slug} not in ('new', 'create', 'edit', 'settings', 'admin', 'api', 'account', 'give', 'giving', 'donate', 'report', 'cover', 'search', 'discover', 'harvest', 'login', 'signup', 'help', 'support', 'about', 'terms', 'privacy', 'official', 'staff', 'null', 'undefined')`),
  check("fundraising_page_description", sql`${t.description} is null or (length(${t.description}) between 1 and 5000 and ${t.description} = btrim(${t.description}) and ${t.description} !~ '[\\x01-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]')`),
  check("fundraising_page_version", sql`${t.version} >= 1`)]);
// The page's cover image: the scanned-upload steps of campaign and event covers (pending -> uploaded -> ready or quarantined).
export const fundraisingFiles = pgTable("fundraising_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(), fundraisingId: uuid("fundraising_id").notNull(),
  uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
  key: text("key").notNull().unique(),
  kind: text("kind", { enum: ["cover"] }).notNull().default("cover"),
  name: text("name").notNull(),
  mime: text("mime", { enum: ["image/jpeg", "image/png", "image/webp"] }).notNull(),
  size: integer("size").notNull(),
  checksum: text("checksum").notNull(),
  status: text("status", { enum: ["pending", "uploaded", "quarantined", "ready"] }).notNull().default("pending"),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.tenantId, t.fundraisingId], foreignColumns: [fundraisingCampaigns.tenantId, fundraisingCampaigns.id] }),
  index("fundraising_files_parent_idx").on(t.tenantId, t.fundraisingId),
  check("fundraising_file_kind", sql`${t.kind} = 'cover'`),
  check("fundraising_file_mime", sql`${t.mime} in ('image/jpeg','image/png','image/webp')`),
  check("fundraising_file_name", sql`length(btrim(${t.name})) between 1 and 200`),
  check("fundraising_file_size", sql`${t.size} between 1 and 10485760`),
  check("fundraising_file_checksum", sql`${t.checksum} ~ '^[a-f0-9]{64}$'`),
  check("fundraising_file_status", sql`${t.status} in ('pending','uploaded','quarantined','ready')`),
  check("fundraising_file_key", sql`${t.key} = 'workspaces/' || ${t.tenantId}::text || '/fundraising/' || ${t.fundraisingId}::text || '/files/' || ${t.id}::text`),
]);
// Native blog (0135). One blog per ministry at /blog/<handle>; articles are Docs content with pictures from the ministry's Files. Owners and admins (a
// collaborator with Website at manage) manage both; visitors read only published articles, through the SECURITY DEFINER functions of the migration.
const blogHandleCheck = `'^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$' and position('--' in %s) = 0 and %s not in (${blogReservedHandles.map((h) => `'${h}'`).join(", ")})`;
const blogText = (column: string, max: number) => `(${column} is null or (length(${column}) between 1 and ${max} and ${column} = btrim(${column}) and ${column} !~ '[\\x01-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]'))`;
export const blogSettings = pgTable("blog_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId),
  handle: text("handle").notNull(),
  title: text("title").notNull(),
  intro: text("intro"),
  version: integer("version").notNull().default(1),
  /** Set once, when the blog's first article is first published; the address is fixed from then on. */
  firstPublishedAt: timestamp("first_published_at", { withTimezone: true }),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("blog_settings_handle_idx").on(t.handle),
  check("blog_settings_handle", sql.raw(`"blog_settings"."handle" ~ ${blogHandleCheck.replaceAll("%s", `"blog_settings"."handle"`)}`)),
  check("blog_settings_title", sql.raw(`length("blog_settings"."title") between 1 and 100 and "blog_settings"."title" = btrim("blog_settings"."title")`)),
  check("blog_settings_intro", sql.raw(blogText(`"blog_settings"."intro"`, 500))),
  check("blog_settings_version", sql`${t.version} >= 1`),
]);
export const blogPosts = pgTable("blog_posts", {
  tenantId: uuid("tenant_id").notNull().references(() => blogSettings.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  slug: text("slug").notNull(),
  title: text("title").notNull().default(""),
  excerpt: text("excerpt"),
  body: jsonb("body").$type<import("../lib/blog").BlogBody>().notNull(),
  imageIds: uuid("image_ids").array().notNull().default(sql`'{}'::uuid[]`),
  coverFileId: uuid("cover_file_id").references(() => files.id, { onDelete: "set null" }),
  shareFileId: uuid("share_file_id").references(() => files.id, { onDelete: "set null" }),
  seoTitle: text("seo_title"),
  seoDescription: text("seo_description"),
  /** Readers may give the article a heart; the writer can switch it off in Publish. */
  reactions: boolean("reactions").notNull().default(true),
  harvestPage: boolean("harvest_page").notNull().default(true),
  // The trip project a mission report was written from; the project can go, the article stays (0390 empties only this column).
  /** "Mission report" is what the writer chose, not what is attached: an ordinary article may name a project or carry photos. */
  kind: text("kind").$type<"article" | "report">().notNull().default("article"),
  campaignId: uuid("campaign_id"),
  /** Readers see the project's name only when the writer switches it on. */
  showProject: boolean("show_project").notNull().default(false),
  status: text("status", { enum: ["draft", "scheduled", "published"] }).notNull().default("draft"),
  publishAt: timestamp("publish_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  firstPublishedAt: timestamp("first_published_at", { withTimezone: true }),
  scheduledBy: text("scheduled_by").references(() => users.id, { onDelete: "set null" }),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull().references(() => users.id),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("blog_posts_slug_idx").on(t.tenantId, t.slug),
  index("blog_posts_public_idx").on(t.tenantId, t.publishedAt, t.id).where(sql`${t.status} = 'published'`),
  index("blog_posts_due_idx").on(t.publishAt, t.tenantId, t.id).where(sql`${t.status} = 'scheduled'`),
  index("blog_posts_list_idx").on(t.tenantId, t.updatedAt, t.id),
  foreignKey({ name: "blog_posts_campaign_fk", columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("set null"),
  index("blog_posts_campaign_idx").on(t.tenantId, t.campaignId),
  check("blog_posts_kind", sql`${t.kind} in ('article', 'report')`),
  check("blog_posts_slug", sql.raw(`"blog_posts"."slug" ~ '^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$' and position('--' in "blog_posts"."slug") = 0 and "blog_posts"."slug" not in ('rss', 'feed', 'images', 'page')`)),
  check("blog_posts_title", sql.raw(`length("blog_posts"."title") <= 200 and "blog_posts"."title" = btrim("blog_posts"."title")`)),
  check("blog_posts_text", sql.raw(`${blogText(`"blog_posts"."excerpt"`, 300)} and ${blogText(`"blog_posts"."seo_title"`, 70)} and ${blogText(`"blog_posts"."seo_description"`, 160)}`)),
  check("blog_posts_body", sql`jsonb_typeof(${t.body}) = 'object' and pg_column_size(${t.body}) <= 524288 and (${t.body}->>'type' = 'doc' or (${t.body}->>'kind' = 'harvest-blocks-v1' and jsonb_typeof(${t.body}->'doc') = 'object' and jsonb_typeof(${t.body}->'doc'->'blocks') = 'array'))`),
  check("blog_posts_images", sql`cardinality(${t.imageIds}) <= 50 and array_position(${t.imageIds}, null) is null`),
  check("blog_posts_status", sql`${t.status} in ('draft', 'scheduled', 'published')
    and ((${t.status} = 'scheduled') = (${t.publishAt} is not null))
    and ((${t.status} = 'published') = (${t.publishedAt} is not null))
    and (${t.status} = 'draft' or ${t.firstPublishedAt} is not null or ${t.status} = 'scheduled')`),
  check("blog_posts_version", sql`${t.version} >= 1`),
]);

/** The photos of an article's album, in order. Only chosen ones of a published article are ever read without signing in (blog_public_album). */
export const blogAlbumPhotos = pgTable("blog_album_photos", {
  tenantId: uuid("tenant_id").notNull(),
  postId: uuid("post_id").notNull(),
  fileId: uuid("file_id").notNull(),
  position: integer("position").notNull(),
  caption: text("caption").notNull().default(""),
  addedBy: text("added_by").references(() => users.id, { onDelete: "set null" }),
  chosen: boolean("chosen").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.postId, t.fileId] }),
  foreignKey({ name: "blog_album_photos_post_fk", columns: [t.tenantId, t.postId], foreignColumns: [blogPosts.tenantId, blogPosts.id] }).onDelete("cascade"),
  foreignKey({ name: "blog_album_photos_file_fk", columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id] }).onDelete("cascade"),
  index("blog_album_photos_order_idx").on(t.tenantId, t.postId, t.position),
  index("blog_album_photos_file_idx").on(t.tenantId, t.fileId),
  check("blog_album_photos_caption", sql`length(${t.caption}) <= 300`),
  check("blog_album_photos_position", sql`${t.position} between 0 and 49`),
]);

/** Photos from a trip's team (0393), kept apart from the ministry's files until staff choose one. Never read without signing in. */
export const blogTeamPhotos = pgTable("blog_team_photos", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  bytes: bytea("bytes").notNull(),
  /** The ministry's copy, made when staff first put the photo in a report. */
  fileId: uuid("file_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "blog_team_photos_campaign_fk", columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  foreignKey({ name: "blog_team_photos_file_fk", columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id] }).onDelete("set null"),
  index("blog_team_photos_trip_idx").on(t.tenantId, t.campaignId, t.createdAt),
  index("blog_team_photos_user_idx").on(t.userId),
  index("blog_team_photos_file_idx").on(t.tenantId, t.fileId),
  check("blog_team_photos_shape", sql`${t.mime} in ('image/jpeg', 'image/png', 'image/webp') and octet_length(${t.bytes}) between 1 and 1572864`),
]);
export const blogExternalDestinations = pgTable("blog_external_destinations", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  connectionId: uuid("connection_id").notNull(),
  blogRef: text("blog_ref").notNull(),
  title: text("title").notNull(),
  platform: text("platform", { enum: ["wordpress", "shopify", "wix", "webflow"] }).notNull(),
  health: text("health", { enum: ["unknown", "healthy", "degraded", "failing"] }).notNull(),
  authorization: text("authorization", { enum: ["authorized", "unavailable"] }).notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("blog_external_destination_ref").on(t.tenantId, t.connectionId, t.blogRef),
  foreignKey({ name: "blog_external_destination_connection", columns: [t.tenantId, t.connectionId], foreignColumns: [socialConnections.tenantId, socialConnections.id] }),
  check("blog_external_destination_fields", sql`length(${t.blogRef}) between 1 and 200 and length(${t.title}) between 1 and 200
    and ${t.platform} in ('wordpress','shopify','wix','webflow') and ${t.health} in ('unknown','healthy','degraded','failing')
    and ${t.authorization} in ('authorized','unavailable')`),
]);

export const blogExternalDeliveries = pgTable("blog_external_deliveries", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  postId: uuid("post_id").notNull(),
  destinationId: uuid("destination_id").notNull(),
  mode: text("mode", { enum: ["draft", "same_time", "own_time"] }).notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }),
  status: text("status", { enum: ["queued", "scheduled_on_blog", "published", "draft_on_blog", "failed", "changed_on_blog"] }).notNull().default("queued"),
  reason: text("reason"),
  remoteId: text("remote_id"),
  remoteUrl: text("remote_url"),
  contentHash: text("content_hash"),
  pushedVersion: integer("pushed_version"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  pushedAt: timestamp("pushed_at", { withTimezone: true }),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("blog_external_delivery_target").on(t.tenantId, t.postId, t.destinationId),
  foreignKey({ name: "blog_external_delivery_post", columns: [t.tenantId, t.postId], foreignColumns: [blogPosts.tenantId, blogPosts.id] }).onDelete("cascade"),
  foreignKey({ name: "blog_external_delivery_destination", columns: [t.tenantId, t.destinationId], foreignColumns: [blogExternalDestinations.tenantId, blogExternalDestinations.id] }),
  check("blog_external_delivery_state", sql`(${t.mode} in ('draft','same_time','own_time')) and ((${t.mode} = 'draft') = (${t.requestedAt} is null))
    and ${t.status} in ('queued','scheduled_on_blog','published','draft_on_blog','failed','changed_on_blog')
    and ((${t.status} = 'failed') = (${t.reason} is not null))
    and (${t.reason} is null or ${t.reason} in ('disconnected','authorization','unavailable','invalid_request','remote_missing','outcome_unknown','unsupported'))
    and (${t.contentHash} is null or ${t.contentHash} ~ '^[0-9a-f]{64}$')
    and (${t.remoteId} is null or length(${t.remoteId}) between 1 and 200)
    and (${t.remoteUrl} is null or (length(${t.remoteUrl}) <= 2000 and ${t.remoteUrl} like 'https://%'))`),
]);

export const blogExternalJobs = pgTable("blog_external_jobs", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  deliveryId: uuid("delivery_id").notNull(),
  operation: text("operation", { enum: ["push", "update", "check"] }).notNull(),
  postVersion: integer("post_version").notNull(),
  payload: jsonb("payload").$type<import("../lib/external-blog").ExternalArticleInput>(),
  attempts: integer("attempts").notNull().default(0),
  lease: uuid("lease"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  nextAt: timestamp("next_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ name: "blog_external_job_delivery", columns: [t.tenantId, t.deliveryId], foreignColumns: [blogExternalDeliveries.tenantId, blogExternalDeliveries.id] }).onDelete("cascade"),
  uniqueIndex("blog_external_pending_job").on(t.tenantId, t.deliveryId).where(sql`${t.finishedAt} is null`),
  index("blog_external_due_job").on(t.nextAt, t.id).where(sql`${t.finishedAt} is null`),
  check("blog_external_job_state", sql`${t.operation} in ('push','update','check') and ${t.attempts} between 0 and 4
    and (${t.operation} = 'check' or ${t.payload} is not null or ${t.finishedAt} is not null)
    and (${t.payload} is null or (jsonb_typeof(${t.payload}) = 'object' and pg_column_size(${t.payload}) <= 2097152))
    and ((${t.lease} is null) = (${t.leaseUntil} is null))`),
]);

export const blogExternalAssets = pgTable("blog_external_assets", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").primaryKey().defaultRandom(),
  fileId: uuid("file_id").notNull().references(() => files.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("blog_external_asset_file").on(t.tenantId, t.fileId)]);

export const blogExternalScopeTokens = pgTable("blog_external_scope_tokens", {
  id: uuid("id").primaryKey(),
  backendPid: integer("backend_pid").notNull(),
  purpose: text("purpose").notNull(),
});

// Community points are projected from authoritative activity. Only the scoped points function reads or writes these tables.
export const communityPointSettings = pgTable("community_point_settings", {
  enabled: boolean("enabled").notNull().default(false),
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  postPoints: integer("post_points").notNull().default(5),
  replyPoints: integer("reply_points").notNull().default(2),
  lessonPoints: integer("lesson_points").notNull().default(10),
  eventPoints: integer("event_points").notNull().default(15),
  thresholds: integer("thresholds").array().notNull().default(sql`ARRAY[25, 100, 250]`),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.communityId] }),
  foreignKey({ name: "point_settings_community_fk", columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("community_point_settings_post_points_check", sql`${t.postPoints} BETWEEN 0 AND 1000`),
  check("community_point_settings_reply_points_check", sql`${t.replyPoints} BETWEEN 0 AND 1000`),
  check("community_point_settings_lesson_points_check", sql`${t.lessonPoints} BETWEEN 0 AND 1000`),
  check("community_point_settings_event_points_check", sql`${t.eventPoints} BETWEEN 0 AND 1000`),
]);

export const communityPointAttendance = pgTable("community_point_attendance", {
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  eventId: uuid("event_id").notNull(),
  userId: text("user_id").notNull(),
}, (t) => [
  primaryKey({ name: "point_attendance_pk", columns: [t.tenantId, t.communityId, t.eventId, t.userId] }),
  foreignKey({ name: "point_attendance_event_link_fk", columns: [t.tenantId, t.eventId, t.communityId], foreignColumns: [communityEventLinks.tenantId, communityEventLinks.eventId, communityEventLinks.communityId] }).onDelete("cascade"),
  foreignKey({ name: "point_attendance_member_fk", columns: [t.tenantId, t.communityId, t.userId], foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
]);

export const communityChallenges = pgTable("community_challenges", {
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  title: text("title").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  goal: text("goal", { enum: ["post", "reply", "lesson", "event"] }).notNull(),
  target: integer("target").notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.communityId, t.id] }),
  foreignKey({ name: "community_challenges_community_fk", columns: [t.tenantId, t.communityId], foreignColumns: [communities.tenantId, communities.id] }).onDelete("cascade"),
  check("community_challenges_title_check", sql`length(btrim(${t.title})) BETWEEN 1 AND 120 AND ${t.title} !~ '[[:cntrl:]]'`),
  check("community_challenges_ends_at_check", sql`${t.endsAt} > ${t.startsAt}`),
  check("community_challenges_goal_check", sql`${t.goal} IN ('post', 'reply', 'lesson', 'event')`),
  check("community_challenges_target_check", sql`${t.target} BETWEEN 1 AND 10000`),
]);

export const communityChallengeMembers = pgTable("community_challenge_members", {
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  challengeId: uuid("challenge_id").notNull(),
  userId: text("user_id").notNull(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ name: "challenge_members_pk", columns: [t.tenantId, t.communityId, t.challengeId, t.userId] }),
  foreignKey({ name: "challenge_members_challenge_fk", columns: [t.tenantId, t.communityId, t.challengeId], foreignColumns: [communityChallenges.tenantId, communityChallenges.communityId, communityChallenges.id] }).onDelete("cascade"),
  foreignKey({ name: "challenge_members_member_fk", columns: [t.tenantId, t.communityId, t.userId], foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
]);

export const communityPointsHiddenMembers = pgTable("community_points_hidden_members", {
  tenantId: uuid("tenant_id").notNull(),
  communityId: uuid("community_id").notNull(),
  userId: text("user_id").notNull(),
  hiddenByHost: boolean("hidden_by_host").notNull().default(true),
  hiddenBySelf: boolean("hidden_by_self").notNull().default(false),
}, (t) => [
  primaryKey({ name: "point_hidden_member_pk", columns: [t.tenantId, t.communityId, t.userId] }),
  foreignKey({ name: "point_hidden_member_fk", columns: [t.tenantId, t.communityId, t.userId], foreignColumns: [communityMemberships.tenantId, communityMemberships.communityId, communityMemberships.userId] }).onDelete("cascade"),
  check("point_hidden_member_source", sql`${t.hiddenByHost} OR ${t.hiddenBySelf}`),
]);

export const ministryPaymentAccounts = pgTable("ministry_payment_accounts", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId),
  accountId: text("account_id").notNull().unique(),
  provider: text("provider", { enum: ["fake", "stripe_connect"] }).notNull(),
  legalName: text("legal_name").notNull(),
  currency: text("currency").notNull(),
  country: text("country").notNull(),
  chargesEnabled: boolean("charges_enabled").notNull().default(false),
  payoutsEnabled: boolean("payouts_enabled").notNull().default(false),
  requirementsDue: text("requirements_due").array().notNull().default(sql`ARRAY[]::text[]`),
  disconnectedAt: timestamp("disconnected_at", { withTimezone: true }),
  statusReportedAt: timestamp("status_reported_at", { withTimezone: true }),
}, (t) => [
  unique("ministry_payment_account_tenant_identity").on(t.tenantId, t.accountId),
  check("ministry_payment_account_name", sql`length(btrim(${t.legalName})) between 1 and 200`),
  check("ministry_payment_account_geo", sql`${t.currency} ~ '^[A-Z]{3}$' and ${t.country} ~ '^[A-Z]{2}$'`),
  check("ministry_payment_account_provider", sql`${t.provider} in ('fake','stripe_connect')`),
]);

export const ministryPaymentPrices = pgTable("ministry_payment_prices", {
  tenantId: uuid("tenant_id").notNull(),
  itemId: uuid("item_id").notNull(),
  currency: text("currency").notNull(),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.itemId] }),
  foreignKey({ columns: [t.tenantId, t.itemId], foreignColumns: [catalogItems.tenantId, catalogItems.id] }).onDelete("cascade"),
  check("ministry_payment_price_money", sql`${t.currency} ~ '^[A-Z]{3}$' and ${t.amountMinor} between 1 and 1000000000000`),
]);

export const ministryPaymentIntents = pgTable("ministry_payment_intents", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  payerId: text("payer_id").references(() => users.id, { onDelete: "set null" }),
  accountId: text("account_id").notNull(),
  kind: text("kind", { enum: ["donation", "sale"] }).notNull(),
  cadence: text("cadence", { enum: ["once", "monthly"] }).notNull(),
  itemId: uuid("item_id"),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  currency: text("currency").notNull(),
  legalName: text("legal_name").notNull(),
  personalSupport: boolean("personal_support").notNull().default(false),
  requestKey: text("request_key").notNull(),
  subscriptionEndedAt: timestamp("subscription_ended_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("ministry_payment_intent_request").on(t.tenantId, t.payerId, t.requestKey),
  foreignKey({ columns: [t.tenantId, t.accountId], foreignColumns: [ministryPaymentAccounts.tenantId, ministryPaymentAccounts.accountId] }),
  foreignKey({ columns: [t.tenantId, t.itemId], foreignColumns: [catalogItems.tenantId, catalogItems.id] }),
  check("ministry_payment_intent_money", sql`${t.currency} ~ '^[A-Z]{3}$' and ${t.amountMinor} between 1 and 1000000000000`),
  check("ministry_payment_intent_kind", sql`(${t.kind} = 'donation' and ${t.itemId} is null and ${t.cadence} in ('once','monthly'))
    or (${t.kind} = 'sale' and ${t.itemId} is not null and ${t.cadence} = 'once')`),
]);

export const ministryPaymentLedger = pgTable("ministry_payment_ledger", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  accountId: text("account_id").notNull(),
  intentId: uuid("intent_id"),
  paymentRef: text("payment_ref"),
  objectRef: text("object_ref").notNull(),
  kind: text("kind", { enum: ["charge", "application_fee", "refund", "dispute_opened", "dispute_won", "dispute_lost", "payout"] }).notNull(),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  currency: text("currency").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("ministry_payment_ledger_provider_object").on(t.tenantId, t.accountId, t.kind, t.objectRef),
  foreignKey({ columns: [t.tenantId, t.accountId], foreignColumns: [ministryPaymentAccounts.tenantId, ministryPaymentAccounts.accountId] }),
  foreignKey({ columns: [t.tenantId, t.intentId], foreignColumns: [ministryPaymentIntents.tenantId, ministryPaymentIntents.id] }),
  index("ministry_payment_ledger_tenant_date").on(t.tenantId, t.occurredAt, t.id),
  index("ministry_payment_ledger_related_charge").on(t.tenantId, t.accountId, t.paymentRef),
  check("ministry_payment_ledger_money", sql`${t.currency} ~ '^[A-Z]{3}$' and ${t.amountMinor} between 0 and 1000000000000`),
  check("ministry_payment_ledger_kind", sql`${t.kind} in ('charge','application_fee','refund','dispute_opened','dispute_won','dispute_lost','payout')`),
]);

export const ministryDonationReceipts = pgTable("ministry_donation_receipts", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  ledgerId: uuid("ledger_id").notNull(),
  intentId: uuid("intent_id").notNull(),
  donorId: text("donor_id").references(() => users.id, { onDelete: "set null" }),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  currency: text("currency").notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }).notNull(),
  legalName: text("legal_name").notNull(),
  personalSupport: boolean("personal_support").notNull(),
  cadence: text("cadence", { enum: ["once", "monthly"] }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("ministry_donation_receipt_charge").on(t.tenantId, t.ledgerId),
  foreignKey({ columns: [t.tenantId, t.ledgerId], foreignColumns: [ministryPaymentLedger.tenantId, ministryPaymentLedger.id] }),
  foreignKey({ columns: [t.tenantId, t.intentId], foreignColumns: [ministryPaymentIntents.tenantId, ministryPaymentIntents.id] }),
  index("ministry_donation_receipt_donor").on(t.donorId, t.paidAt, t.id),
]);

export const ministryPaymentEvents = pgTable("ministry_payment_events", {
  provider: text("provider", { enum: ["fake", "stripe_connect"] }).notNull(),
  eventId: text("event_id").notNull(),
  accountId: text("account_id").notNull(),
  outcome: text("outcome", { enum: ["recorded", "ignored"] }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.provider, t.eventId] }),
  check("ministry_payment_event_outcome", sql`${t.outcome} in ('recorded','ignored')`),
]);

export const ministryPaymentGrants = pgTable("ministry_payment_grants", {
  backend: integer("backend").primaryKey(),
  transaction: text("transaction").notNull(),
  mode: text("mode", { enum: ["checkout", "event"] }).notNull(),
  accountId: text("account_id"),
  provider: text("provider").notNull(),
});

export const ministryPaymentOnboarding = pgTable("ministry_payment_onboarding", {
  tenantId: uuid("tenant_id").notNull().references(() => ministryPaymentAccounts.tenantId),
  requestKey: text("request_key").notNull(),
  fingerprint: text("fingerprint").notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.requestKey] })]);

export const ministryProfiles = pgTable("ministry_profiles", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId),
  published: boolean("published").notNull().default(false),
  version: integer("version").notNull().default(1),
}, (t) => [check("ministry_profile_version", sql`${t.version} > 0`)]);

export const ministryProfileFields = pgTable("ministry_profile_fields", {
  tenantId: uuid("tenant_id").notNull().references(() => ministryProfiles.tenantId, { onDelete: "cascade" }),
  field: text("field").notNull(),
  value: jsonb("value").notNull(),
  visibility: text("visibility", { enum: ["public", "members", "staff"] }).notNull().default("staff"),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.field] }),
  check("ministry_profile_field_name", sql`${t.field} in ('name','description','logo','cover','tradition','website','email','phone','socialLinks','serviceTimes','pastor','languages','accessibility')`),
  check("ministry_profile_field_visibility", sql`${t.visibility} in ('public','members','staff')`),
]);

export const ministryLocations = pgTable("ministry_locations", {
  tenantId: uuid("tenant_id").notNull().references(() => ministryProfiles.tenantId, { onDelete: "cascade" }),
  id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  address1: text("address1").notNull(),
  address2: text("address2"),
  city: text("city").notNull(),
  region: text("region"),
  postalCode: text("postal_code"),
  country: text("country").notNull(),
  serviceTimes: jsonb("service_times").$type<string[]>().notNull().default([]),
  // Services with a day (1 Monday to 7 Sunday), a local time and a name (0284). The free lines above stay readable.
  services: jsonb("services").$type<{ day: number; time: string; name: string }[]>().notNull().default([]),
  primary: boolean("is_primary").notNull().default(false),
  visibility: text("visibility", { enum: ["public", "members", "staff"] }).notNull().default("staff"),
  // The pin the ministry owner placed on a map (0274). Both or neither; never derived from the address.
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  // The address changed after the pin was placed: nobody is shown the pin until the owner confirms or moves it.
  pinCheck: boolean("pin_check").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("ministry_locations_one_primary").on(t.tenantId).where(sql`${t.primary}`),
  check("ministry_location_visibility", sql`${t.visibility} in ('public','members','staff')`),
  check("ministry_location_services", sql`jsonb_typeof(${t.services}) = 'array' and jsonb_array_length(${t.services}) <= 20`),
  check("ministry_location_pin", sql`(${t.latitude} is null) = (${t.longitude} is null) and coalesce(${t.latitude} between -90 and 90, true) and coalesce(${t.longitude} between -180 and 180, true) and (not ${t.pinCheck} or ${t.latitude} is not null)`),
  index("ministry_locations_public_pin").on(t.latitude, t.longitude).where(sql`${t.latitude} is not null and ${t.visibility} = 'public'`),
]);

export const ministryProfileReadGrants = pgTable("ministry_profile_read_grants", {
  backend: integer("backend").primaryKey(),
  transaction: text("transaction").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  assetId: uuid("asset_id"),
});

export const volunteerRoles = pgTable("volunteer_roles", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  campaignId: uuid("campaign_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  department: text("department", { enum: departmentKeys }),
  archived: boolean("archived").notNull().default(false),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }),
  unique("campaign_department_role").on(t.tenantId, t.campaignId, t.department),
  check("campaign_department_required", sql`${t.campaignId} is null or ${t.department} is not null`),
  check("volunteer_role_name", sql`length(btrim(${t.name})) between 1 and 120 and length(${t.description}) <= 2000`),
  check("volunteer_role_department", sql`${t.department} in (${sql.raw(departmentKeys.map(key => `'${key}'`).join(", "))})`),
]);

export const volunteers = pgTable("volunteers", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  roleId: uuid("role_id").notNull(),
  userId: text("user_id"),
  contactId: uuid("contact_id"),
  // 0294: someone who accepted an invitation to serve without being a ministry member. The open record is their whole access.
  accountId: text("account_id").references(() => users.id),
  leader: boolean("leader").notNull().default(false),
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
  note: text("note"),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("volunteers_role_identity").on(t.tenantId, t.id, t.roleId),
  foreignKey({ columns: [t.tenantId, t.roleId], foreignColumns: [volunteerRoles.tenantId, volunteerRoles.id] }),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade"),
  // CRM inactivity review (0175): a volunteer role is activity for its person.
  index("volunteers_contact_idx").on(t.tenantId, t.contactId).where(sql`${t.contactId} is not null`),
  index("volunteers_account_idx").on(t.accountId).where(sql`${t.accountId} is not null`),
  // 0294: one open record per person per team, whichever way the person is known.
  uniqueIndex("volunteers_open_user").on(t.tenantId, t.roleId, t.userId).where(sql`${t.endDate} is null and ${t.userId} is not null`),
  uniqueIndex("volunteers_open_contact").on(t.tenantId, t.roleId, t.contactId).where(sql`${t.endDate} is null and ${t.contactId} is not null`),
  uniqueIndex("volunteers_open_account").on(t.tenantId, t.roleId, t.accountId).where(sql`${t.endDate} is null and ${t.accountId} is not null`),
  check("volunteer_person", sql`num_nonnulls(${t.userId}, ${t.contactId}, ${t.accountId}) = 1`),
  // One day before the start (0292): stopped before serving, so it never counts.
  check("volunteer_dates", sql`${t.endDate} >= ${t.startDate} - 1 and length(${t.note}) <= 2000`),
]);

export const volunteerSlots = pgTable("volunteer_slots", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  roleId: uuid("role_id").notNull(),
  eventId: uuid("event_id"),
  title: text("title").notNull(),
  serviceDate: date("service_date").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  needed: integer("needed").notNull(),
  open: boolean("open").notNull().default(false),
  // 0339: the service this shift belongs to (the team of a service order).
  serviceId: uuid("service_id"),
  // A cancelled shift keeps who was on it, so they still see it with the message.
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelMessage: text("cancel_message"),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.serviceId], foreignColumns: [services.tenantId, services.id] }).onDelete("set null"),
  index("volunteer_slot_service").on(t.tenantId, t.serviceId).where(sql`${t.serviceId} is not null`),
  unique("volunteer_slot_role").on(t.tenantId, t.id, t.roleId),
  foreignKey({ columns: [t.tenantId, t.roleId], foreignColumns: [volunteerRoles.tenantId, volunteerRoles.id] }),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }),
  index("volunteer_slot_date").on(t.tenantId, t.serviceDate, t.id),
  check("volunteer_slot_cancel_message", sql`${t.cancelMessage} is null or char_length(${t.cancelMessage}) <= 500`),
  check("volunteer_slot_one_parent", sql`num_nonnulls(${t.eventId}, ${t.serviceId}) <= 1`),
  check("volunteer_slot_details", sql`length(btrim(${t.title})) between 1 and 120 and ${t.needed} between 1 and 500 and ${t.endsAt} > ${t.startsAt}`),
]);

export const volunteerAssignments = pgTable("volunteer_assignments", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  slotId: uuid("slot_id").notNull(),
  roleId: uuid("role_id").notNull(),
  userId: text("user_id"),
  volunteerId: uuid("volunteer_id"),
  // 0339: the person said "I'll be there".
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  /** Their answer was about an earlier day or time (0341). */
  answerOutdatedAt: timestamp("answer_outdated_at", { withTimezone: true }),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("volunteer_assignment_slot_user").on(t.tenantId, t.slotId, t.userId),
  unique("volunteer_assignment_slot_volunteer").on(t.tenantId, t.slotId, t.volunteerId),
  index("volunteer_assignments_user_idx").on(t.userId).where(sql`${t.userId} is not null`),
  foreignKey({ columns: [t.tenantId, t.slotId, t.roleId], foreignColumns: [volunteerSlots.tenantId, volunteerSlots.id, volunteerSlots.roleId] }),
  foreignKey({ columns: [t.tenantId, t.volunteerId, t.roleId], foreignColumns: [volunteers.tenantId, volunteers.id, volunteers.roleId] }).onDelete("cascade"),
  // 0294: an account, not a membership: someone who accepted an invitation to serve is assigned the same way, so one person holds one place.
  foreignKey({ name: "volunteer_assignments_account_fk", columns: [t.userId], foreignColumns: [users.id] }),
  check("volunteer_assignment_person", sql`num_nonnulls(${t.userId}, ${t.volunteerId}) = 1`),
]);

export const volunteerAvailability = pgTable("volunteer_availability", {
  tenantId: uuid("tenant_id").notNull(),
  userId: text("user_id").notNull(),
  unavailableDate: date("unavailable_date").notNull(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.userId, t.unavailableDate] }),
  // 0294: still one ministry per row; no ministry sees dates given to another.
  foreignKey({ name: "volunteer_availability_account_fk", columns: [t.userId], foreignColumns: [users.id] }),
]);

export const volunteerRequests = pgTable("volunteer_requests", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  slotId: uuid("slot_id").notNull(),
  userId: text("user_id").notNull(),
  replacementUserId: text("replacement_user_id"),
  kind: text("kind", { enum: ["swap", "decline"] }).notNull(),
  state: text("state", { enum: ["pending", "approved", "rejected", "cancelled", "declined"] }).notNull().default("pending"),
  // Founder decision 27 Nov: the named replacement accepts a swap before staff can approve it.
  replacementAcceptedAt: timestamp("replacement_accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  uniqueIndex("volunteer_request_pending").on(t.tenantId, t.slotId, t.userId).where(sql`${t.state} = 'pending'`),
  foreignKey({ columns: [t.tenantId, t.slotId], foreignColumns: [volunteerSlots.tenantId, volunteerSlots.id] }),
  foreignKey({ name: "volunteer_requests_account_fk", columns: [t.userId], foreignColumns: [users.id] }),
  foreignKey({ columns: [t.tenantId, t.replacementUserId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  check("volunteer_request_state", sql`${t.state} in ('pending','approved','rejected','cancelled','declined')`),
  check("volunteer_request_acceptance", sql`${t.replacementAcceptedAt} is null or ${t.kind} = 'swap'`),
  check("volunteer_request_kind", sql`((${t.kind} = 'swap' and ${t.replacementUserId} <> ${t.userId}) or ${t.kind} = 'decline') and (${t.kind} = 'swap') = (${t.replacementUserId} is not null)`),
]);

export const volunteerRosterGrants = pgTable("volunteer_roster_grants", {
  backend: integer("backend").primaryKey(),
  transaction: text("transaction").notNull(),
  tenantId: uuid("tenant_id").notNull(),
});

// An accepted link grants a parent only a count of active outreach campaigns.
export const churchNetworkLinks = pgTable("church_network_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  parentId: uuid("parent_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  childId: uuid("child_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  requestedBy: text("requested_by").notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  acceptedBy: text("accepted_by"),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  unlinkedBy: text("unlinked_by"),
  unlinkedAt: timestamp("unlinked_at", { withTimezone: true }),
}, (t) => [
  uniqueIndex("church_network_current_pair").on(t.parentId, t.childId).where(sql`${t.unlinkedAt} IS NULL`),
  index("church_network_child").on(t.childId),
  check("church_network_distinct_ministries", sql`${t.parentId} <> ${t.childId}`),
  check("church_network_audit_pairs", sql`(${t.acceptedBy} IS NULL) = (${t.acceptedAt} IS NULL)
    AND (${t.unlinkedBy} IS NULL) = (${t.unlinkedAt} IS NULL)`),
]);

// Directory publication and verification are separate from profile publication.
export const churchDirectoryEntries = pgTable("church_directory_entries", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  optedIn: boolean("opted_in").notNull().default(false),
  // When Harvest staff verified the listing, or its owner last confirmed the details. The listing shows for 12 months from then.
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  // The owner's claim (migration 0288): how staff can check it, and that every public meeting place is a public venue. Staff only.
  claimMethod: text("claim_method"),
  claimEvidence: text("claim_evidence"),
  publicVenuesConfirmedAt: timestamp("public_venues_confirmed_at", { withTimezone: true }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  rejectedReason: text("rejected_reason"),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  // The public name and addresses as staff last approved them: a later change queues the listing again, shown to staff old against new.
  verifiedFacts: jsonb("verified_facts"),
  // Migration 0445: 'church', or the kind of another ministry. Church features read church entries only.
  kind: text("kind").notNull().default("church"),
  // Another ministry's own choice of what to say about where it is. Never filled in for it, and may all stay empty.
  areaCity: text("area_city"),
  areaRegion: text("area_region"),
  areaCountry: text("area_country"),
  // The places the owner confirmed one by one, as marks of each place as it then was (no address kept here). Ministry listings only.
  venueMarks: text("venue_marks").array(),
}, t => [check("church_listing_area", sql`${t.kind} in ('church','ministry_nonprofit','evangelist_missionary') and char_length(${t.areaCity}) <= 80 and char_length(${t.areaRegion}) <= 80 and ${t.areaCountry} ~ '^[A-Z]{2}$' and (${t.kind} <> 'church' or num_nonnulls(${t.areaCity}, ${t.areaRegion}, ${t.areaCountry}) = 0)`),
  check("church_listing_claim", sql`${t.claimMethod} in ('website','contact','manual') and char_length(${t.claimEvidence}) <= 200 and char_length(${t.rejectedReason}) <= 500`)]);

// A signed-in person's report about one listing (migration 0288): private to them and Harvest staff.
export const churchListingReports = pgTable("church_listing_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => churchDirectoryEntries.tenantId, { onDelete: "cascade" }),
  reporterId: text("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, t => [
  check("church_listing_report", sql`${t.kind} in ('wrong_details','closed','moved','duplicate','not_a_church','not_a_ministry','private_place') and char_length(${t.detail}) <= 500`),
  uniqueIndex("church_listing_report_open").on(t.tenantId, t.reporterId).where(sql`${t.resolvedAt} is null`),
  index("church_listing_report_reporter").on(t.reporterId, t.createdAt),
]);

// Retention state and evidence are worker-definer-only. The marker stores no contact content.
export const retentionRuleStatus = pgTable("retention_rule_status", {
  rule: text("rule").primaryKey(),
  intervalHours: integer("interval_hours").notNull(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastErrorCode: text("last_error_code"),
  incidentClaimedAt: timestamp("incident_claimed_at", { withTimezone: true }),
}, t => [check("retention_rule_status_interval_hours_check", sql`${t.intervalHours} > 0`)]);

export const retentionRuleRuns = pgTable("retention_rule_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  rule: text("rule").notNull().references(() => retentionRuleStatus.rule, { onDelete: "no action", onUpdate: "no action" }),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  durationMs: integer("duration_ms").notNull(),
  deleted: integer("deleted").notNull(),
  anonymised: integer("anonymised").notNull(),
  flagged: integer("flagged").notNull(),
  errorCode: text("error_code"),
}, t => [
  index("retention_rule_runs_expiry").on(t.finishedAt, t.id),
  check("retention_rule_runs_duration_ms_check", sql`${t.durationMs} >= 0`),
  check("retention_rule_runs_deleted_check", sql`${t.deleted} >= 0`),
  check("retention_rule_runs_anonymised_check", sql`${t.anonymised} >= 0`),
  check("retention_rule_runs_flagged_check", sql`${t.flagged} >= 0`),
  check("retention_rule_runs_error_code_check", sql`${t.errorCode} in ('row_failed','batch_limit','database_error')`),
]);

// One row per live CRM contact (founder decision 1 Dec 2026): `verified_at` is the Connect verification, null when the person was never verified;
// `review_due` is the 24-month inactivity flag and `flagged_at` when it was last raised (kept by a trigger, null while not flagged).
export const retentionContactReviews = pgTable("retention_contact_reviews", {
  tenantId: uuid("tenant_id").notNull(),
  contactId: uuid("contact_id").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  reviewDue: boolean("review_due").notNull().default(false),
  flaggedAt: timestamp("flagged_at", { withTimezone: true }),
}, t => [
  primaryKey({ columns: [t.tenantId, t.contactId] }),
  check("retention_contact_review_flag", sql`${t.reviewDue} = (${t.flaggedAt} is not null)`),
  foreignKey({ name: "retention_contact_reviews_tenant_id_contact_id_fkey",
    columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade").onUpdate("cascade"),
]);

// 0188: "Recently opened" on the phone Home. One row per person, ministry and item; opening it again moves it up. The service keeps the latest 20 and
// shows only items the person can still read. Rows go with the membership (losing access, account deletion) and with an erased contact (trigger).
// 0189 adds articles, forms and products (founder, 4 Dec).
export const recentItemKinds = ["doc", "contact", "campaign", "community", "article", "form", "product"] as const;
export const recentItems = pgTable("recent_items", {
  tenantId: uuid("tenant_id").notNull(),
  userId: text("user_id").notNull(),
  kind: text("kind", { enum: recentItemKinds }).notNull(),
  itemId: uuid("item_id").notNull(),
  openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.userId, t.kind, t.itemId] }),
  index("recent_items_latest_idx").on(t.tenantId, t.userId, t.openedAt),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  check("recent_item_kind", sql`${t.kind} in ('doc','contact','campaign','community','article','form','product')`),
]);

// 0194: starred people (founder, 4 Dec 2026: the People list's star toggle and Starred chip). Per person: each member stars for themselves only,
// never for the ministry. Rows go with the membership (losing access, account deletion), with a deleted contact (cascade) and with an erased
// contact (trigger, as recent_items).
export const crmContactStars = pgTable("crm_contact_stars", {
  tenantId: uuid("tenant_id").notNull(),
  userId: text("user_id").notNull(),
  contactId: uuid("contact_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.userId, t.contactId] }),
  index("crm_contact_stars_contact_idx").on(t.tenantId, t.contactId),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade").onUpdate("cascade"),
]);

// HC-18. The application and worker read these tables only through scoped functions.
export const churchReferralLiaisons = pgTable("church_referral_liaisons", {
  tenantId: uuid("tenant_id").notNull(),
  userId: text("user_id").notNull(),
  assignedBy: text("assigned_by").references(() => users.id, { onDelete: "set null" }),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.userId] }),
  foreignKey({ name: "church_referral_liaison_member_fk", columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
]);

export const churchReferralInvites = pgTable("church_referral_invites", {
  id: uuid("id").primaryKey(),
  sendingTenant: uuid("sending_tenant").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  receivingTenant: uuid("receiving_tenant").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  senderUserId: text("sender_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  linkId: uuid("link_id").notNull(),
  sendingName: text("sending_name").notNull(),
  receivingName: text("receiving_name").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [index("church_referral_invite_expiry").on(t.expiresAt, t.id)]);

export const churchReferrals = pgTable("church_referrals", {
  id: uuid("id").primaryKey(),
  sendingTenant: uuid("sending_tenant").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  receivingTenant: uuid("receiving_tenant").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  senderUserId: text("sender_user_id").references(() => users.id, { onDelete: "set null" }),
  linkId: uuid("link_id").notNull(),
  state: text("state").notNull().default("sent"),
  version: integer("version").notNull().default(1),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
}, t => [
  index("church_referral_inbox").on(t.receivingTenant, t.sentAt.desc(), t.id.desc()),
  index("church_referral_outbox").on(t.sendingTenant, t.sentAt.desc(), t.id.desc()),
  index("church_referral_expiry").on(t.expiresAt, t.id),
  index("church_referral_open_link").on(t.linkId).where(sql`${t.state} = 'sent'`),
  check("church_referral_distinct_churches", sql`${t.sendingTenant} <> ${t.receivingTenant}`),
  check("church_referral_state", sql`${t.state} in ('sent','accepted','declined','expired','withdrawn')`),
  check("church_referral_lifetime", sql`${t.expiresAt} = ${t.sentAt} + interval '2160 hours' and ${t.version} >= 1`),
  check("church_referral_decision_shape", sql`(${t.state} = 'sent') = (${t.decidedAt} is null) and (${t.state} <> 'accepted' or ${t.acceptedAt} is not null)`),
]);

export const churchReferralSecrets = pgTable("church_referral_secrets", {
  referralId: uuid("referral_id").primaryKey().references(() => churchReferrals.id, { onDelete: "cascade" }),
  subjectUserId: text("subject_user_id").references(() => users.id, { onDelete: "cascade" }),
  envelope: jsonb("envelope").notNull(),
  requestHash: text("request_hash").notNull(),
  inviteHash: text("invite_hash").notNull(),
  withdrawalHash: text("withdrawal_hash").notNull(),
  crmConsentId: uuid("crm_consent_id"),
}, t => [
  index("church_referral_subject").on(t.subjectUserId, t.referralId),
  check("church_referral_envelope", sql`jsonb_typeof(${t.envelope}) = 'object' and ${t.envelope}->>'version' = '2' and pg_column_size(${t.envelope}) <= 16384`),
  index("church_referral_crm_consent").on(t.crmConsentId).where(sql`${t.crmConsentId} is not null`),
]);

export const churchReferralNotices = pgTable("church_referral_notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  recipientUserId: text("recipient_user_id").notNull(),
  referralId: uuid("referral_id").notNull().references(() => churchReferrals.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp("read_at", { withTimezone: true }),
}, t => [
  foreignKey({ name: "church_referral_notice_member_fk", columns: [t.tenantId, t.recipientUserId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  index("church_referral_notice_recipient").on(t.tenantId, t.recipientUserId, t.createdAt.desc(), t.id),
  index("church_referral_notice_referral").on(t.referralId),
  check("church_referral_notice_kind", sql`${t.kind} in ('sent','accepted','declined','withdrawn')`),
]);

export const churchReferralAudit = pgTable("church_referral_audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  referralId: uuid("referral_id"),
  actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
  liaisonUserId: text("liaison_user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index("church_referral_audit_expiry").on(t.createdAt, t.id),
  index("church_referral_audit_referral").on(t.referralId),
  check("church_referral_audit_action", sql`${t.action} in ('liaison_added','liaison_removed','consented','sent','disclosed','accepted','declined','withdrawn','expired','erased','spam','crm_requested','crm_added','subject_read')`),
]);

export const churchReferralPause = pgTable("church_referral_pause", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  paused: boolean("paused").notNull(),
});

export const churchReferralLimits = pgTable("church_referral_limits", {
  day: date("day").notNull(),
  scope: text("scope").notNull(),
  count: integer("count").notNull(),
}, t => [primaryKey({ columns: [t.day, t.scope] }), check("church_referral_limit_count", sql`${t.count} between 1 and 20`)]);

export const churchReferralRetentionStatus = pgTable("church_referral_retention_status", {
  singleton: boolean("singleton").primaryKey().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }).notNull(),
}, t => [check("church_referral_retention_singleton", sql`${t.singleton}`)]);

// Harvest Mobile M19 (0236): each person's phone Home in one ministry: block order, hidden blocks and quick-action tiles. Private to the person; the row
// goes with the membership. Lists match src/lib/home-layout.ts.
export const homeLayouts = pgTable("home_layouts", {
  tenantId: uuid("tenant_id").notNull(),
  userId: text("user_id").notNull(),
  blockOrder: text("block_order").array().notNull(),
  hiddenBlocks: text("hidden_blocks").array().notNull(),
  quickActions: text("quick_actions").array().notNull(),
  // 0263: the apps pinned to Home (null = the ministry type's defaults) and the Home groups this person collapsed. Lists match src/lib/phone-apps.ts and home-layout.ts.
  favorites: text("favorites").array(),
  collapsedGroups: text("collapsed_groups").array().notNull().default(sql`'{}'::text[]`),
  // 0318: the Home groups in the person's order (null = default) and the ones they hid.
  groupOrder: text("group_order").array(),
  hiddenGroups: text("hidden_groups").array().notNull().default(sql`'{}'::text[]`),
  // 0450: the person's order of the phone drawer's tiles (null = the founder's order); the ids are `drawerTileIds` in src/lib/phone-apps.ts.
  appOrder: text("app_order").array(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  check("home_layout_app_order", sql`${t.appOrder} is null or (${t.appOrder} <@ ARRAY['workspace','finances','social','newsletter','forms','products','events','docs','files','public','reports','browser']::text[] and cardinality(${t.appOrder}) <= 12)`),
  check("home_layout_group_order", sql`${t.groupOrder} is null or (${t.groupOrder} <@ ARRAY['favorites','myWork','activeProjects','recent','pinned']::text[] and cardinality(${t.groupOrder}) <= 5)`),
  check("home_layout_hidden_groups", sql`${t.hiddenGroups} <@ ARRAY['favorites','myWork','activeProjects','recent','pinned']::text[] and cardinality(${t.hiddenGroups}) <= 5`),
  check("home_layout_favorites", sql`${t.favorites} is null or (${t.favorites} <@ ARRAY['people','projects','tasks','calendar','finance','giving','social','newsletter','forms','communities','courses','store','events','docs','files','website','reports']::text[] and cardinality(${t.favorites}) <= 17)`),
  check("home_layout_collapsed", sql`${t.collapsedGroups} <@ ARRAY['favorites','myWork','activeProjects','recent','pinned']::text[] and cardinality(${t.collapsedGroups}) <= 5`),
  check("home_layout_blocks", sql`${t.blockOrder} <@ ARRAY['communities','quick','figures','notifications','focus','recent']::text[] and cardinality(${t.blockOrder}) = 6`),
  check("home_layout_hidden", sql`${t.hiddenBlocks} <@ ARRAY['communities','quick','figures','notifications','focus','recent']::text[] and cardinality(${t.hiddenBlocks}) <= 6`),
  check("home_layout_quick", sql`${t.quickActions} <@ ARRAY['task','document','upload','event','campaign','person','organization','pipeline','form','fundraiser','expense','socialPost','newsletter','automation','article','linkInBio','adCampaign','autoDm','course','digitalProduct','community']::text[] and cardinality(${t.quickActions}) <= 8`),
]);

/** Pin to Home (0318): a person, project (campaign) or form a member pinned. Ids only; the title is read live with their rights. */
export const homePins = pgTable("home_pins", {
  tenantId: uuid("tenant_id").notNull(),
  userId: text("user_id").notNull(),
  kind: text("kind").$type<"person" | "project" | "form">().notNull(),
  personId: uuid("person_id"),
  projectId: uuid("project_id"),
  formId: uuid("form_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  recordId: uuid("record_id").notNull().generatedAlwaysAs(sql`coalesce("person_id", "project_id", "form_id")`),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.userId, t.kind, t.recordId] }),
  index("home_pins_person_idx").on(t.tenantId, t.personId),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.personId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade").onUpdate("cascade"),
  foreignKey({ columns: [t.tenantId, t.projectId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.formId], foreignColumns: [forms.tenantId, forms.id] }).onDelete("cascade"),
  check("home_pin_record", sql`num_nonnulls(${t.personId}, ${t.projectId}, ${t.formId}) = 1 and ${t.kind} = case when ${t.personId} is not null then 'person' when ${t.projectId} is not null then 'project' else 'form' end`),
]);

// Office browser (0232): bookmarks and the notice dismissal, private per person and ministry. Rows go with the membership. Open tabs are never stored.
// The address is the http(s) address the person bookmarked; Harvest never fetches, proxies or stores the site itself.
export const officeBookmarks = pgTable("office_bookmarks", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: text("user_id").notNull(),
  title: text("title").notNull(),
  url: text("url").notNull(),
  position: integer("position").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("office_bookmarks_owner_idx").on(t.tenantId, t.userId, t.position),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
  check("office_bookmark_title", sql`length(btrim(${t.title})) between 1 and 120 and length(${t.title}) <= 120`),
  check("office_bookmark_url", sql`length(${t.url}) <= 2048 and ${t.url} ~* '^https?://[^/?#[:space:]]+'`),
  check("office_bookmark_position", sql`${t.position} >= 0`),
]);
/** One row per person and ministry once they dismiss the Browser notice. */
export const officeBrowserSettings = pgTable("office_browser_settings", {
  tenantId: uuid("tenant_id").notNull(),
  userId: text("user_id").notNull(),
  noticeDismissedAt: timestamp("notice_dismissed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.userId] }),
  foreignKey({ columns: [t.tenantId, t.userId], foreignColumns: [workspaceMembers.tenantId, workspaceMembers.userId] }).onDelete("cascade"),
]);

export const bibleLanguages = pgTable("bible_languages", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
});

export const bibleVersions = pgTable("bible_versions", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  languageCode: text("language_code").notNull().references(() => bibleLanguages.code),
  licenseName: text("license_name").notNull(),
  licenseUrl: text("license_url").notNull(),
  attributionText: text("attribution_text").notNull(),
  sourceUrl: text("source_url").notNull(),
  sourceEdition: text("source_edition").notNull(),
  sourceSha256: text("source_sha256").notNull(),
  licenseReview: text("license_review").notNull(),
  status: text("status").$type<"draft" | "published" | "retired">().notNull().default("draft"),
}, (t) => [
  check("bible_version_status", sql`${t.status} in ('draft', 'published', 'retired')`),
  index("bible_versions_language_idx").on(t.languageCode, t.code),
]);

export const bibleBooks = pgTable("bible_books", {
  versionCode: text("version_code").notNull().references(() => bibleVersions.code),
  position: integer("position").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
}, (t) => [
  primaryKey({ columns: [t.versionCode, t.position] }),
  unique("bible_book_code").on(t.versionCode, t.code),
  check("bible_book_position", sql`${t.position} > 0`),
]);

export const bibleChapters = pgTable("bible_chapters", {
  versionCode: text("version_code").notNull(),
  bookPosition: integer("book_position").notNull(),
  number: integer("number").notNull(),
}, (t) => [
  primaryKey({ columns: [t.versionCode, t.bookPosition, t.number] }),
  foreignKey({ name: "bible_chapter_book_fk", columns: [t.versionCode, t.bookPosition], foreignColumns: [bibleBooks.versionCode, bibleBooks.position] }),
  check("bible_chapter_number", sql`${t.number} > 0`),
]);

export const bibleVerses = pgTable("bible_verses", {
  versionCode: text("version_code").notNull(),
  bookPosition: integer("book_position").notNull(),
  chapter: integer("chapter").notNull(),
  number: integer("number").notNull(),
  text: text("text").notNull(),
  headings: text("headings").array().notNull().default(sql`ARRAY[]::text[]`),
  italics: jsonb("italics").$type<{ start: number; end: number }[]>().notNull().default([]),
}, (t) => [
  primaryKey({ columns: [t.versionCode, t.bookPosition, t.chapter, t.number] }),
  foreignKey({ name: "bible_verse_chapter_fk", columns: [t.versionCode, t.bookPosition, t.chapter],
    foreignColumns: [bibleChapters.versionCode, bibleChapters.bookPosition, bibleChapters.number] }),
  check("bible_verse_number", sql`${t.number} > 0`),
  index("bible_verses_english_search_idx").using("gin", sql`to_tsvector('pg_catalog.english'::regconfig, ${t.text})`),
  index("bible_verses_simple_search_idx").using("gin", sql`to_tsvector('pg_catalog.simple'::regconfig, ${t.text})`),
]);

export const noteFolders = pgTable("note_folders", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().notNull(),
  name: text("name").notNull(),
}, t => [primaryKey({ columns: [t.userId, t.id] })]);

export const personalNotes = pgTable("personal_notes", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().notNull(),
  folderId: uuid("folder_id"),
  title: text("title").notNull(),
  body: text("body").notNull(),
  pinned: boolean("pinned").default(false).notNull(),
  source: jsonb("source"),
  version: integer("version").default(1).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  primaryKey({ columns: [t.userId, t.id] }),
  foreignKey({ columns: [t.userId, t.folderId], foreignColumns: [noteFolders.userId, noteFolders.id] }),
]);
// Personal prayers (migration 0264, R5-5): private to the person, row-level security by user. `lastPrayedOn` is the person's own calendar day of "I prayed today".
export const personalPrayers = pgTable("personal_prayers", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().notNull(),
  title: text("title").notNull(),
  body: text("body").default("").notNull(),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  lastPrayedOn: date("last_prayed_on", { mode: "string" }),
  version: integer("version").default(1).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.userId, t.id] }), index("personal_prayers_user_idx").on(t.userId, t.createdAt.desc()),
  check("personal_prayers_title", sql`char_length(${t.title}) between 1 and 200`), check("personal_prayers_body", sql`char_length(${t.body}) <= 5000`)]);
// Churches a person follows (migration 0265, R5-6): private to the person, row-level security by user. Rows are added only by `church_follow()`, which checks that the church is
// in the verified directory; the app role cannot insert directly.
export const churchFollows = pgTable("church_follows", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  // 0289: any ministry may be followed, not only a church listed in the directory.
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.userId, t.tenantId] }), index("church_follows_tenant_idx").on(t.tenantId)]);
// 0289: a person's saved community posts. Only the reference is kept; the text is read live under the community's own rules.
export const communityPostSaves = pgTable("community_post_saves", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  postId: uuid("post_id").notNull().references(() => communityPosts.id, { onDelete: "cascade" }),
  // The community's address is fixed once published, so it can be kept to read the post again.
  communitySlug: text("community_slug").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.userId, t.postId] }), index("community_post_saves_user_idx").on(t.userId, t.createdAt), index("community_post_saves_post_idx").on(t.postId)]);
// 0289: up to when a person has read their activity feed. The feed itself is computed, never stored.
export const activityReads = pgTable("activity_reads", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  readUntil: timestamp("read_until", { withTimezone: true }).notNull(),
});
// Personal reminders (migration 0266, R5-8): private to the person, row-level security by user. `dueOn` and `dueTime` are the person's own calendar day and clock time (no time zone), as "I prayed today".
export const personalReminders = pgTable("personal_reminders", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().notNull(),
  title: text("title").notNull(),
  dueOn: date("due_on", { mode: "string" }).notNull(),
  dueTime: text("due_time"),
  location: text("location"),
  doneAt: timestamp("done_at", { withTimezone: true }),
  version: integer("version").default(1).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.userId, t.id] }), index("personal_reminders_user_due_idx").on(t.userId, t.dueOn),
  check("personal_reminders_title", sql`char_length(${t.title}) between 1 and 200`), check("personal_reminders_time", sql`${t.dueTime} is null or ${t.dueTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
  check("personal_reminders_location", sql`${t.location} is null or char_length(${t.location}) between 1 and 200`)]);
// Saved personal items. Exactly one generated key links each pin to its owner's source row.
export const personalPins = pgTable("personal_pins", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().notNull(),
  itemType: text("item_type", { enum: ["note", "prayer", "reminder"] }).notNull(),
  itemId: uuid("item_id").notNull(),
  noteId: uuid("note_id").generatedAlwaysAs(sql`case when item_type = 'note' then item_id end`),
  prayerId: uuid("prayer_id").generatedAlwaysAs(sql`case when item_type = 'prayer' then item_id end`),
  reminderId: uuid("reminder_id").generatedAlwaysAs(sql`case when item_type = 'reminder' then item_id end`),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  primaryKey({ columns: [t.userId, t.id] }),
  check("personal_pins_type", sql`${t.itemType} in ('note', 'prayer', 'reminder')`),
  uniqueIndex("personal_pins_user_item_idx").on(t.userId, t.itemType, t.itemId),
  index("personal_pins_user_created_idx").on(t.userId, t.createdAt.desc(), t.id),
  foreignKey({ name: "personal_pins_note_fk", columns: [t.userId, t.noteId], foreignColumns: [personalNotes.userId, personalNotes.id] }).onDelete("cascade"),
  foreignKey({ name: "personal_pins_prayer_fk", columns: [t.userId, t.prayerId], foreignColumns: [personalPrayers.userId, personalPrayers.id] }).onDelete("cascade"),
  foreignKey({ name: "personal_pins_reminder_fk", columns: [t.userId, t.reminderId], foreignColumns: [personalReminders.userId, personalReminders.id] }).onDelete("cascade"),
]);
// Ministry plan (migration 0244, docs/prd/freemium-pricing-business-model.md). A ministry with no row is on the Free plan. Owners change the plan; the
// staff override is set by operators only (no application route writes it). Read by src/server/plans.ts.
export const ministryPlans = pgTable("ministry_plans", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId),
  plan: text("plan").notNull().default("free"),
  staffOverride: text("staff_override"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("ministry_plan_value", sql`${t.plan} in ('free', 'starter', 'pro', 'organization')`),
  check("ministry_plan_override", sql`${t.staffOverride} is null or ${t.staffOverride} in ('all_features')`)]);
// Append-only history of plan changes (owners only). Written with the ministry_plans row and an audit entry in the same transaction.
export const ministryPlanChanges = pgTable("ministry_plan_changes", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  fromPlan: text("from_plan").notNull(),
  toPlan: text("to_plan").notNull(),
  actorId: text("actor_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ministry_plan_changes_tenant_idx").on(t.tenantId, t.createdAt),
  check("ministry_plan_change_from", sql`${t.fromPlan} in ('free', 'starter', 'pro', 'organization')`),
  check("ministry_plan_change_to", sql`${t.toPlan} in ('free', 'starter', 'pro', 'organization')`)]);

/** A ministry's reading plan (0275): the ministry edits `draft`; readers see `published`, set only by Harvest staff approval. Passage references only. */
export const readingPlans = pgTable("reading_plans", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").defaultRandom().notNull(),
  draft: jsonb("draft").notNull(),
  status: text("status", { enum: ["draft", "submitted", "approved", "rejected", "suspended"] }).default("draft").notNull(),
  published: jsonb("published"),
  reviewReason: text("review_reason"),
  version: integer("version").default(1).notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  // 0330: when the plan last became published (set by a trigger), for "New".
  publishedAt: timestamp("published_at", { withTimezone: true }),
}, t => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique("reading_plans_id").on(t.id),
  check("reading_plans_status", sql`${t.status} in ('draft', 'submitted', 'approved', 'rejected', 'suspended') and ${t.version} > 0`),
  check("reading_plans_size", sql`jsonb_typeof(${t.draft}) = 'object' and pg_column_size(${t.draft}) <= 1048576`),
]);
/** The plans a person follows and the days they have read. Owner-only; no scores or streaks. */
export const personalReadingPlans = pgTable("personal_reading_plans", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  planId: uuid("plan_id").notNull().references(() => readingPlans.id, { onDelete: "cascade" }),
  // 0330: the days read, by each day's own id, so an edit that inserts, moves or removes a day never moves what was read.
  doneDays: uuid("done_days").array().default(sql`'{}'`).notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  // 0330. `parts` is {day number: finished part keys}; stars are the person's own; the reminder is a time of day in their zone.
  startDate: date("start_date"),
  parts: jsonb("parts").$type<Record<string, string[]>>().notNull().default(sql`'{}'::jsonb`),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  stars: smallint("stars"),
  reminderAt: time("reminder_at"),
  reminderZone: text("reminder_zone"),
}, t => [
  primaryKey({ columns: [t.userId, t.planId] }),
  check("personal_reading_plans_done_days", sql`cardinality(${t.doneDays}) <= 366`),
  check("personal_reading_plans_parts", sql`jsonb_typeof(${t.parts}) = 'object' and pg_column_size(${t.parts}) <= 131072`),
  check("personal_reading_plans_stars", sql`${t.stars} between 1 and 5`),
  check("personal_reading_plans_reminder", sql`(${t.reminderAt} is null) = (${t.reminderZone} is null) and length(${t.reminderZone}) <= 64`),
  index("personal_reading_plans_plan_idx").on(t.planId),
]);
/** Plans a person kept for later (0330). Owner-only rows. */
export const personalSavedPlans = pgTable("personal_saved_plans", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  planId: uuid("plan_id").notNull().references(() => readingPlans.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.userId, t.planId] }), index("personal_saved_plans_plan_idx").on(t.planId)]);
/** A ministry's plan covers (0330): uploaded like a community picture, shown where the plan names one. */
export const readingPlanCoverFiles = pgTable("reading_plan_cover_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  mime: text("mime", { enum: ["image/jpeg", "image/png", "image/webp"] }).notNull(),
  size: integer("size").notNull(),
  checksum: text("checksum").notNull(),
  status: text("status", { enum: ["pending", "uploaded", "quarantined", "ready"] }).default("pending").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  check("reading_plan_cover_mime", sql`${t.mime} in ('image/jpeg','image/png','image/webp')`),
  check("reading_plan_cover_name", sql`length(btrim(${t.name})) between 1 and 200`),
  check("reading_plan_cover_size", sql`${t.size} between 1 and 10485760`),
  check("reading_plan_cover_checksum", sql`${t.checksum} ~ '^[a-f0-9]{64}$'`),
  check("reading_plan_cover_status", sql`${t.status} in ('pending','uploaded','quarantined','ready')`),
  check("reading_plan_cover_key", sql`${t.key} = 'workspaces/' || ${t.tenantId}::text || '/reading-plans/covers/' || ${t.id}::text`),
  index("reading_plan_cover_files_tenant").on(t.tenantId),
]);
/** A person's opt-in minister profile (U06, 0276). Owner-only rows; directory reads go through definer functions. `suspended_at` is set by Harvest staff only. */
export const ministerProfiles = pgTable("minister_profiles", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  id: uuid("id").notNull().defaultRandom().unique(),
  displayName: text("display_name").notNull(),
  showPhoto: boolean("show_photo").notNull().default(false),
  roles: text("roles").array().notNull().default(sql`'{}'`),
  skills: text("skills").array().notNull().default(sql`'{}'`),
  languages: text("languages").array().notNull().default(sql`'{}'`),
  about: text("about").notNull().default(""),
  experience: text("experience").notNull().default(""),
  country: text("country"),
  region: text("region"),
  denomination: text("denomination"),
  denominationOther: text("denomination_other"),
  travel: boolean("travel").notNull().default(false),
  online: boolean("online").notNull().default(false),
  availability: text("availability", { enum: ["available", "limited", "not_accepting"] }).notNull().default("not_accepting"),
  availableUntil: date("available_until"),
  terms: text("terms").array().notNull().default(sql`'{}'`),
  visibility: text("visibility", { enum: ["hidden", "churches", "public"] }).notNull().default("hidden"),
  paused: boolean("paused").notNull().default(false),
  adultConfirmedAt: timestamp("adult_confirmed_at", { withTimezone: true }),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("minister_profile_visibility", sql`${t.visibility} in ('hidden','churches','public') and ${t.availability} in ('available','limited','not_accepting')`),
  // Only adults are listed. A hidden or paused profile needs nothing.
  check("minister_profile_adult", sql`${t.visibility} = 'hidden' or ${t.paused} or ${t.adultConfirmedAt} is not null`),
  check("minister_profile_lengths", sql`char_length(${t.displayName}) <= 80 and (${t.visibility} = 'hidden' or ${t.paused} or char_length(${t.displayName}) >= 1) and char_length(${t.about}) <= 1000 and char_length(${t.experience}) <= 1500 and coalesce(char_length(${t.region}) <= 60, true)
    and cardinality(${t.roles}) <= 9 and cardinality(${t.skills}) <= 12 and cardinality(${t.languages}) <= 10 and cardinality(${t.terms}) <= 3`),
  check("minister_profile_denomination", sql`coalesce(${t.denomination} in ('Non-denominational','Baptist','Pentecostal','Charismatic','Evangelical','Methodist','Presbyterian','Lutheran','Anglican','Reformed','Adventist','Orthodox','Catholic','Other'), true) and (${t.denominationOther} is null or (coalesce(${t.denomination}, '') = 'Other' and char_length(${t.denominationOther}) <= 60))`),
  check("minister_profile_roles", sql`${t.roles} <@ array['pastor','evangelist','missionary','teacher','worship_leader','musician','speaker','worker','volunteer']::text[] and ${t.terms} <@ array['volunteer','honorarium','paid']::text[]`),
  index("minister_profiles_listed").on(t.visibility, t.country).where(sql`${t.visibility} <> 'hidden' and not ${t.paused}`),
]);

/** A person's one home church (0283): private to them. Rows are written only by `home_church_set()`, which checks they may choose that church. */
export const homeChurches = pgTable("home_churches", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("home_churches_tenant_idx").on(t.tenantId)]);
// Invite to serve (0294). The address is kept only while the invitation is pending. It never names whether an account exists: nothing is looked up
// when it is made, and the person finds it when they read, by their own verified address.
export const volunteerInvitations = pgTable("volunteer_invitations", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), roleId: uuid("role_id").notNull(),
  slotIds: uuid("slot_ids").array().notNull().default(sql`'{}'::uuid[]`),
  email: text("email"), tokenHash: text("token_hash").notNull(),
  status: text("status", { enum: ["pending", "accepted", "declined", "revoked", "expired"] }).notNull().default("pending"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  sendCount: integer("send_count").notNull().default(0),
  acceptedBy: text("accepted_by").references(() => users.id),
  // Set only when a leader picked a member: leaders then see that name, never the address.
  invitedMemberId: text("invited_member_id").references(() => users.id),
  // A keyed hash of the typed address or picked person, kept after the address is gone so the 30-day wait can find it (0354).
  repeatKey: text("repeat_key"),
  // Invited shifts that were full at the moment of the yes (0375), so the leader sees who is still without one.
  missedSlotIds: uuid("missed_slot_ids").array().notNull().default(sql`'{}'::uuid[]`),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  check("volunteer_invitation_member", sql`${t.invitedMemberId} is null or ${t.status} = 'pending'`),
  foreignKey({ name: "volunteer_invitations_role_fk", columns: [t.tenantId, t.roleId], foreignColumns: [volunteerRoles.tenantId, volunteerRoles.id] }).onDelete("cascade"),
  unique("volunteer_invitations_token").on(t.tokenHash),
  uniqueIndex("volunteer_invitations_open").on(t.tenantId, t.roleId, t.email, sql`coalesce(${t.invitedMemberId}, '')`).where(sql`${t.status} = 'pending'`),
  index("volunteer_invitations_email_idx").on(t.email).where(sql`${t.status} = 'pending'`),
  check("volunteer_invitation_email", sql`(${t.status} = 'pending') = (${t.email} is not null) and ${t.email} = lower(${t.email}) and length(${t.email}) between 3 and 254`),
  check("volunteer_invitation_slots", sql`cardinality(${t.slotIds}) <= 20 and ${t.sendCount} between 0 and 4`),
]);
// "Don't invite me again", set by the signed-in person for one ministry. Keyed to the account; no address is kept.
export const volunteerInviteBlocks = pgTable("volunteer_invite_blocks", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }), id: uuid("id").notNull().defaultRandom(),
  accountId: text("account_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }), unique("volunteer_invite_blocks_account").on(t.tenantId, t.accountId)]);
// Project links (U02-04, 0295): an existing course or download, file, doc, article, form or person placed on a campaign. Each row points at the one
// canonical record through its own tenant-composite reference; removing a link never touches the record. Events, QR links and fundraisers keep their own links.
export const campaignLinks = pgTable("campaign_links", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), campaignId: uuid("campaign_id").notNull(),
  courseId: uuid("course_id"), fileId: uuid("file_id"), docId: uuid("doc_id"), articleId: uuid("article_id"), formId: uuid("form_id"), contactId: uuid("contact_id"),
  // 0353 (U07-05): a linked person who is a partner of the project. A label only: it gives no access and says nothing about money.
  partner: boolean("partner").notNull().default(false),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  foreignKey({ name: "campaign_links_course_fk", columns: [t.tenantId, t.courseId], foreignColumns: [catalogItems.tenantId, catalogItems.id] }).onDelete("cascade"),
  foreignKey({ name: "campaign_links_file_fk", columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id] }).onDelete("cascade"),
  foreignKey({ name: "campaign_links_doc_fk", columns: [t.tenantId, t.docId], foreignColumns: [docs.tenantId, docs.id] }).onDelete("cascade"),
  foreignKey({ name: "campaign_links_article_fk", columns: [t.tenantId, t.articleId], foreignColumns: [blogPosts.tenantId, blogPosts.id] }).onDelete("cascade"),
  foreignKey({ name: "campaign_links_form_fk", columns: [t.tenantId, t.formId], foreignColumns: [forms.tenantId, forms.id] }).onDelete("cascade"),
  // Erasure re-keys a person to a tombstone, which the link follows (and is then hidden); a merge moves it to the survivor first (0295).
  foreignKey({ name: "campaign_links_contact_fk", columns: [t.tenantId, t.contactId], foreignColumns: [contacts.tenantId, contacts.id] }).onDelete("cascade").onUpdate("cascade"),
  unique("campaign_links_course").on(t.tenantId, t.campaignId, t.courseId), unique("campaign_links_file").on(t.tenantId, t.campaignId, t.fileId),
  unique("campaign_links_doc").on(t.tenantId, t.campaignId, t.docId), unique("campaign_links_article").on(t.tenantId, t.campaignId, t.articleId),
  unique("campaign_links_form").on(t.tenantId, t.campaignId, t.formId), unique("campaign_links_contact").on(t.tenantId, t.campaignId, t.contactId),
  check("campaign_link_partner", sql`not ${t.partner} or ${t.contactId} is not null`),
  check("campaign_link_one_target", sql`num_nonnulls(${t.courseId}, ${t.fileId}, ${t.docId}, ${t.articleId}, ${t.formId}, ${t.contactId}) = 1`),
]);

/**
 * A project report (workflows PRD, WF-10): drafted, sent to review and finished. A finished one keeps the figures of that day and never changes; the
 * next is a new version. Money raised lives in its own table, which only owners and admins may read (migration 0331).
 */
export const campaignReports = pgTable("campaign_reports", {
  tenantId: uuid("tenant_id").notNull(), id: uuid("id").notNull().defaultRandom(), campaignId: uuid("campaign_id").notNull(),
  version: integer("version").notNull(), status: text("status").$type<"draft" | "review" | "finished">().notNull().default("draft"),
  summary: text("summary").notNull().default(""), figures: jsonb("figures"), revision: integer("revision").notNull().default(1),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }), finishedBy: text("finished_by").references(() => users.id, { onDelete: "set null" }),
  finishedAt: timestamp("finished_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // 0353 (U07-05): files of the project picked as evidence for this version. Ids only; names are read under the reader's own file access.
  evidence: uuid("evidence").array().notNull().default(sql`'{}'`),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  check("campaign_report_evidence", sql`cardinality(${t.evidence}) <= 20`),
  foreignKey({ columns: [t.tenantId, t.campaignId], foreignColumns: [campaigns.tenantId, campaigns.id] }).onDelete("cascade"),
  unique("campaign_reports_version").on(t.tenantId, t.campaignId, t.version),
  uniqueIndex("campaign_reports_open").on(t.tenantId, t.campaignId).where(sql`${t.status} <> 'finished'`),
  check("campaign_report_state", sql`${t.status} in ('draft', 'review', 'finished') and char_length(${t.summary}) <= 5000 and (${t.status} = 'finished') = (${t.figures} is not null)`),
]);

export const campaignReportMoney = pgTable("campaign_report_money", {
  tenantId: uuid("tenant_id").notNull(), reportId: uuid("report_id").notNull(), currency: text("currency").notNull(), raisedCents: bigint("raised_cents", { mode: "bigint" }).notNull(),
  // 0354 (WF-08): pledges open or accepted in this currency; never added to what was given.
  pledgedCents: bigint("pledged_cents", { mode: "bigint" }).notNull().default(sql`0`),
}, (t) => [primaryKey({ columns: [t.tenantId, t.reportId, t.currency] }),
  foreignKey({ columns: [t.tenantId, t.reportId], foreignColumns: [campaignReports.tenantId, campaignReports.id] }).onDelete("cascade"),
]);

/** A person's saved verses: bookmarks, highlights and reflections. References only, never the Scripture text. Owner-only (0290). */
export const personalBibleSaved = pgTable("personal_bible_saved", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().notNull(),
  kind: text("kind", { enum: ["bookmark", "highlight", "reflection"] }).notNull(),
  version: text("version").notNull(),
  book: text("book").notNull(),
  chapter: integer("chapter").notNull(),
  verse: integer("verse").notNull(),
  endVerse: integer("end_verse").notNull(),
  color: text("color", { enum: ["sage", "sand", "blue", "violet", "rose"] }),
  body: text("body"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  primaryKey({ columns: [t.userId, t.id] }),
  check("personal_bible_saved_kind", sql`${t.kind} in ('bookmark', 'highlight', 'reflection')`),
  check("personal_bible_saved_passage", sql`${t.version} ~ '^[A-Z0-9]{2,12}$' and ${t.book} ~ '^[A-Z0-9]{3}$' and ${t.chapter} between 1 and 200 and ${t.verse} between 1 and 200 and ${t.endVerse} between ${t.verse} and 200`),
  check("personal_bible_saved_content", sql`(${t.kind} = 'highlight') = (${t.color} is not null) and (${t.color} is null or ${t.color} in ('sage', 'sand', 'blue', 'violet', 'rose')) and (${t.kind} = 'reflection') = (${t.body} is not null) and (${t.body} is null or char_length(${t.body}) between 1 and 5000)`),
  uniqueIndex("personal_bible_saved_mark_idx").on(t.userId, t.kind, t.version, t.book, t.chapter, t.verse, t.endVerse).where(sql`${t.kind} <> 'reflection'`),
  index("personal_bible_saved_chapter_idx").on(t.userId, t.version, t.book, t.chapter),
]);

/** A ministry's private shortlist of ministers (0285). Written and read only through definer functions. */
export const ministerShortlists = pgTable("minister_shortlists", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  ministerId: uuid("minister_id").notNull().references(() => ministerProfiles.id, { onDelete: "cascade" }),
  addedBy: text("added_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.ministerId] }), index("minister_shortlists_minister").on(t.ministerId)]);

/** A person's report of a minister profile, for Harvest staff (0285). Removed 180 days after it is resolved. */
export const ministerReports = pgTable("minister_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  ministerId: uuid("minister_id").notNull().references(() => ministerProfiles.id, { onDelete: "cascade" }),
  reporterId: text("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason", { enum: ["impersonation", "false_information", "inappropriate", "safety", "other"] }).notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [
  check("minister_report_shape", sql`${t.reason} in ('impersonation','false_information','inappropriate','safety','other') and char_length(${t.note}) <= 500`),
  uniqueIndex("minister_reports_one_open").on(t.reporterId, t.ministerId).where(sql`${t.resolvedAt} is null`),
]);

/** A message asking for contact or service: to a listed church, or from a verified church to a listed minister (0287). Definer access only. */
export const inquiries = pgTable("inquiries", {
  id: uuid("id").primaryKey().defaultRandom(),
  churchId: uuid("church_id").references(() => workspaces.tenantId, { onDelete: "cascade" }),
  ministerId: uuid("minister_id").references(() => ministerProfiles.id, { onDelete: "cascade" }),
  senderId: text("sender_id").references(() => users.id, { onDelete: "set null" }),
  senderTenantId: uuid("sender_tenant_id").references(() => workspaces.tenantId, { onDelete: "cascade" }),
  senderName: text("sender_name").notNull(),
  senderEmail: text("sender_email").notNull().default(""),
  purpose: text("purpose", { enum: ["contact", "visit"] }),
  role: text("role").notNull().default(""),
  message: text("message").notNull(),
  startsOn: date("starts_on"),
  endsOn: date("ends_on"),
  online: boolean("online").notNull().default(false),
  place: text("place").notNull().default(""),
  // "expired" (0309): 30 days without an answer. Read from the date; stored only when the same person writes again.
  status: text("status", { enum: ["sent", "accepted", "declined", "withdrawn", "expired"] }).notNull().default("sent"),
  // An invitation's optional terms (0309): no amounts.
  travel: text("travel", { enum: ["", "covered", "not_covered", "discuss"] }).notNull().default(""),
  pay: text("pay", { enum: ["", "volunteer", "honorarium", "paid", "discuss"] }).notNull().default(""),
  reply: text("reply").notNull().default(""),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  reportReason: text("report_reason", { enum: ["impersonation", "false_information", "inappropriate", "safety", "other"] }),
  reportedAt: timestamp("reported_at", { withTimezone: true }),
  reportResolvedAt: timestamp("report_resolved_at", { withTimezone: true }),
}, (t) => [
  check("inquiry_receiver", sql`(${t.churchId} is null) <> (${t.ministerId} is null)`),
  check("inquiry_sender", sql`(${t.ministerId} is not null) = (${t.senderTenantId} is not null) and (${t.churchId} is not null) = (${t.purpose} is not null)`),
  check("inquiry_terms", sql`${t.travel} in ('','covered','not_covered','discuss') and ${t.pay} in ('','volunteer','honorarium','paid','discuss')`),
  check("inquiry_shape", sql`${t.status} in ('sent','accepted','declined','withdrawn','expired') and (${t.status} = 'withdrawn' or char_length(${t.message}) >= 1) and char_length(${t.message}) <= 1000 and char_length(${t.reply}) <= 1000 and char_length(${t.role}) <= 80 and char_length(${t.place}) <= 120 and (${t.endsOn} is null or ${t.startsOn} <= ${t.endsOn})`),
  uniqueIndex("inquiries_one_open_invitation").on(t.senderTenantId, t.ministerId).where(sql`${t.status} = 'sent' and ${t.ministerId} is not null`),
  uniqueIndex("inquiries_one_open_contact").on(t.senderId, t.churchId).where(sql`${t.status} = 'sent' and ${t.churchId} is not null`),
  index("inquiries_church").on(t.churchId, t.createdAt),
  index("inquiries_minister").on(t.ministerId, t.createdAt),
  index("inquiries_sender").on(t.senderId),
]);

/** A recipient blocking a sender (0287): a minister blocks a church, a church blocks a person. */
export const inquiryBlocks = pgTable("inquiry_blocks", {
  id: uuid("id").primaryKey().defaultRandom(),
  blockerUserId: text("blocker_user_id").references(() => users.id, { onDelete: "cascade" }),
  blockerTenantId: uuid("blocker_tenant_id").references(() => workspaces.tenantId, { onDelete: "cascade" }),
  blockedUserId: text("blocked_user_id").references(() => users.id, { onDelete: "cascade" }),
  blockedTenantId: uuid("blocked_tenant_id").references(() => workspaces.tenantId, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("inquiry_block_pair", sql`(${t.blockerUserId} is not null and ${t.blockedTenantId} is not null and ${t.blockerTenantId} is null and ${t.blockedUserId} is null)
    or (${t.blockerTenantId} is not null and ${t.blockedUserId} is not null and ${t.blockerUserId} is null and ${t.blockedTenantId} is null)`),
  uniqueIndex("inquiry_blocks_minister").on(t.blockerUserId, t.blockedTenantId),
  uniqueIndex("inquiry_blocks_church").on(t.blockerTenantId, t.blockedUserId),
]);

// 0333: where a draft came from. The draft itself lives in its own module; this row only remembers the source and a fingerprint of its words then.
export const linkedDrafts = pgTable("linked_drafts", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  sourceKind: text("source_kind", { enum: ["article", "event", "doc", "project"] }).notNull(),
  sourceId: uuid("source_id").notNull(),
  sourceVersion: integer("source_version"),
  sourceHash: text("source_hash").notNull(),
  lines: jsonb("lines").$type<import("../lib/linked-drafts").Line[]>().notNull(),
  keptHash: text("kept_hash"),
  targetKind: text("target_kind", { enum: ["social", "newsletter", "lesson", "article", "workbook", "report"] }).notNull(),
  targetId: uuid("target_id"),
  targetPart: uuid("target_part"),
  requestId: uuid("request_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  unique("linked_drafts_request").on(t.tenantId, t.requestId),
  index("linked_drafts_source_idx").on(t.tenantId, t.sourceKind, t.sourceId),
  index("linked_drafts_target_idx").on(t.tenantId, t.targetKind, t.targetId),
  check("linked_drafts_kinds", sql`${t.sourceKind} in ('article','event','doc','project') and ${t.targetKind} in ('social','newsletter','lesson','article','workbook','report')
    and ${t.sourceHash} ~ '^[0-9a-f]{64}$'`),
]);

/** 0337: a member's own choice to be shown as an author (off by default), with an optional line such as "Pastor". Photo, name and bio stay on the person. */
export const workspaceAuthors = pgTable("workspace_authors", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  shown: boolean("shown").notNull().default(false),
  /** 0365: the person's own yes to being named on the ministry's articles, apart from courses and products. */
  articles: boolean("articles").notNull().default(false),
  line: text("line"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.userId] }), index("workspace_authors_user_idx").on(t.userId),
  check("workspace_authors_line", sql`${t.line} is null or char_length(trim(${t.line})) between 1 and 60`)]);
export const servicePartKinds = ["song", "reading", "message", "prayer", "other"] as const;
/** 0339 (U03-15): a service and its order. Part times are computed from the start and the minutes, never stored. */
export const services = pgTable("services", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  id: uuid("id").notNull().defaultRandom(),
  title: text("title").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  arriveMinutes: integer("arrive_minutes").default(45),
  eventId: uuid("event_id"),
  version: integer("version").notNull().default(1),
  sharedAt: timestamp("shared_at", { withTimezone: true }),
  sharedVersion: integer("shared_version"),
  /** Taken off the Services page; its shifts stay (0341). */
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  sharedTitle: text("shared_title"), sharedStartsAt: timestamp("shared_starts_at", { withTimezone: true }), sharedArriveMinutes: integer("shared_arrive_minutes"),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.eventId], foreignColumns: [events.tenantId, events.id] }).onDelete("set null"),
  index("services_starts").on(t.tenantId, t.startsAt, t.id),
  check("service_details", sql`length(btrim(${t.title})) between 1 and 120 and (${t.arriveMinutes} is null or ${t.arriveMinutes} between 0 and 600) and ${t.version} > 0`),
]);
export const serviceParts = pgTable("service_parts", {
  tenantId: uuid("tenant_id").notNull(),
  id: uuid("id").notNull().defaultRandom(),
  serviceId: uuid("service_id").notNull(),
  position: integer("position").notNull(),
  kind: text("kind", { enum: servicePartKinds }).notNull(),
  title: text("title").notNull(),
  minutes: integer("minutes").notNull(),
  who: text("who").notNull().default(""),
  roleId: uuid("role_id"),
  songKey: text("song_key"),
  note: text("note").notNull().default(""),
  noteShared: boolean("note_shared").notNull().default(false),
  fileId: uuid("file_id"), fileShared: boolean("file_shared").notNull().default(true),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId, t.serviceId], foreignColumns: [services.tenantId, services.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.roleId], foreignColumns: [volunteerRoles.tenantId, volunteerRoles.id] }).onDelete("set null"),
  index("service_parts_order").on(t.tenantId, t.serviceId, t.position),
  foreignKey({ columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id] }).onDelete("set null"),
  check("service_part_kind", sql`${t.kind} in ('song','reading','message','prayer','other')`),
  check("service_part_details", sql`length(btrim(${t.title})) between 1 and 120 and ${t.minutes} between 0 and 600 and length(${t.who}) <= 120 and (${t.songKey} is null or length(${t.songKey}) between 1 and 8) and length(${t.note}) <= 2000 and ${t.position} >= 0`),
]);
export const serviceOrders = pgTable("service_orders", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  id: uuid("id").notNull().defaultRandom(),
  name: text("name").notNull(),
  parts: jsonb("parts").notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  index("service_orders_name").on(t.tenantId, t.name),
  check("service_order_details", sql`length(btrim(${t.name})) between 1 and 120 and jsonb_typeof(${t.parts}) = 'array' and jsonb_array_length(${t.parts}) <= 100 and octet_length(${t.parts}::text) <= 300000`),
]);

/** 0341: what the team sees of a service's order, written only by `service_share`. No person's id. */
export const serviceSharedParts = pgTable("service_shared_parts", {
  tenantId: uuid("tenant_id").notNull(), serviceId: uuid("service_id").notNull(), position: integer("position").notNull(), kind: text("kind").notNull(), title: text("title").notNull(),
  minutes: integer("minutes").notNull(), who: text("who").notNull().default(""), roleId: uuid("role_id"), songKey: text("song_key"), note: text("note").notNull().default(""), fileId: uuid("file_id"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.serviceId, t.position] }),
  foreignKey({ columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id] }).onDelete("set null"),
  foreignKey({ columns: [t.tenantId, t.serviceId], foreignColumns: [services.tenantId, services.id] }).onDelete("cascade"),
  foreignKey({ columns: [t.tenantId, t.roleId], foreignColumns: [volunteerRoles.tenantId, volunteerRoles.id] }).onDelete("set null")]);

/** U07: which of the fixed internal steps a ministry has switched on (off by default). No person is stored; the switch is in the audit log. */
export const automationSteps = pgTable("automation_steps", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  step: text("step").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
  // Set when the step could not make what it owed, cleared when it works again: one notice to the owner per failing spell.
  failedAt: timestamp("failed_at", { withTimezone: true }),
  failureReadAt: timestamp("failure_read_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tenantId, t.step] }),
  check("automation_steps_known", sql`${t.step} in ('followup_task','thanks_task','project_report') and (not ${t.enabled} or ${t.enabledAt} is not null)`)]);

/** U07: what a step made, once per source record. */
export const automationRuns = pgTable("automation_runs", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId),
  id: uuid("id").notNull().defaultRandom(),
  step: text("step").notNull(),
  sourceId: uuid("source_id").notNull(),
  recordId: uuid("record_id"),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }),
  unique("automation_runs_once").on(t.tenantId, t.step, t.sourceId),
  index("automation_runs_recent").on(t.tenantId, t.ranAt)]);

/** 0347 (U10-10): a ministry that is closing. Written only by ministry_set_closing() and a restore replay; asked through ministry_closing(). */
export const ministryClosings = pgTable("ministry_closings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => workspaces.tenantId),
  closedAt: timestamp("closed_at", { withTimezone: true }).notNull().defaultNow(),
  closedBy: text("closed_by").references(() => users.id, { onDelete: "set null" }),
});

/** The virus check of one uploaded object (0400). Reached only through the file_scan_* functions: the app and worker have no table grants. */
export const fileScans = pgTable("file_scans", {
  id: uuid("id").primaryKey().defaultRandom(), tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  tableName: text("table_name").notNull(), fileId: uuid("file_id").notNull(), objectKey: text("object_key").notNull(), checksum: text("checksum").notNull(),
  name: text("name").notNull(), mime: text("mime").notNull(), size: bigint("size", { mode: "number" }).notNull(),
  uploaderId: text("uploader_id").references(() => users.id, { onDelete: "set null" }),
  state: text("state", { enum: ["waiting", "clean", "infected", "expired"] }).notNull().default("waiting"),
  attempts: integer("attempts").notNull().default(0), nextTry: timestamp("next_try", { withTimezone: true }).notNull().defaultNow(),
  receipts: text("receipts").array().notNull().default(sql`'{}'::text[]`),
  objectDeletedAt: timestamp("object_deleted_at", { withTimezone: true }), readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), decidedAt: timestamp("decided_at", { withTimezone: true }),
}, (t) => [unique("file_scans_object").on(t.objectKey, t.checksum), index("file_scans_due").on(t.state, t.nextTry), index("file_scans_uploader").on(t.uploaderId, t.createdAt),
  check("file_scan_state", sql`${t.state} in ('waiting', 'clean', 'infected', 'expired')`)]);

/** U13-09: the legal texts a person agreed to. Written only for oneself, never changed or removed by the app (0420). */
export const legalAcceptances = pgTable("legal_acceptances", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  document: text("document").notNull(),
  version: text("version").notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.document, t.version] }),
  check("legal_acceptance_document", sql`${t.document} in ('terms','privacy','guidelines')`)]);

/** 0391: one heart per person and article; tap again to take it back. No comments anywhere. */
export const blogHearts = pgTable("blog_hearts", {
  tenantId: uuid("tenant_id").notNull(),
  postId: uuid("post_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.postId, t.userId] }),
  foreignKey({ name: "blog_hearts_post_fk", columns: [t.tenantId, t.postId], foreignColumns: [blogPosts.tenantId, blogPosts.id] }).onDelete("cascade"),
  index("blog_hearts_user_idx").on(t.userId)]);
/** 0392 (Help): a problem or an idea a person sent to Harvest. Only its sender and Harvest staff read it; no ministry does. */
export const helpReports = pgTable("help_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** Sent by the device with the report: sending twice makes one report. */
  clientKey: uuid("client_key").notNull(),
  kind: text("kind").notNull(),
  state: text("state").notNull().default("received"),
  body: text("body").notNull(),
  /** A problem: how much it gets in the way. */
  weight: text("weight"),
  /** An idea: what it is about. */
  topic: text("topic"),
  /** Exactly what "Details we add" showed; null when the person left them out. */
  details: jsonb("details").$type<{ screen: string; version: string; device: string; browser: string; time: string }>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("help_reports_once").on(t.userId, t.clientKey),
  index("help_reports_state_idx").on(t.state, t.lastMessageAt),
  check("help_reports_shape", sql`${t.kind} in ('problem','idea') and ${t.state} in ('received','working','fixed') and length(${t.body}) between 1 and 4000 and (${t.weight} is null or ${t.weight} in ('little','going','stuck'))
    and (${t.topic} is null or ${t.topic} in ('people','services','events','giving','newsletter','community','other')) and (${t.details} is null or pg_column_size(${t.details}) <= 2000)`)]);

export const helpMessages = pgTable("help_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  reportId: uuid("report_id").notNull().references(() => helpReports.id, { onDelete: "cascade" }),
  fromStaff: boolean("from_staff").notNull().default(false),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Staff took the words away (they named other people); the person sees that they were removed. */
  removedAt: timestamp("removed_at", { withTimezone: true }),
}, (t) => [index("help_messages_report_idx").on(t.reportId, t.createdAt), check("help_messages_body", sql`length(${t.body}) <= 4000`)]);

/** At most three per report: a picture the person chose, re-encoded on their device and parsed by the server. The app role never selects the bytes. */
export const helpPictures = pgTable("help_pictures", {
  id: uuid("id").primaryKey().defaultRandom(),
  reportId: uuid("report_id").notNull().references(() => helpReports.id, { onDelete: "cascade" }),
  bytes: bytea("bytes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
}, (t) => [index("help_pictures_report_idx").on(t.reportId), check("help_pictures_size", sql`${t.bytes} is null or octet_length(${t.bytes}) between 1 and 614400`)]);

/** An answer or a change of state, written by the database for the report's sender. In the app only. */
export const helpNotices = pgTable("help_notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reportId: uuid("report_id").notNull().references(() => helpReports.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp("read_at", { withTimezone: true }),
}, (t) => [index("help_notices_user_idx").on(t.userId, t.createdAt), check("help_notices_kind", sql`${t.kind} in ('answer','state')`)]);

/** A known issue, in Harvest's own words: it never names who reported it. Shown once published. */
export const helpIssues = pgTable("help_issues", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  state: text("state").notNull().default("received"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("help_issues_shape", sql`length(${t.title}) between 1 and 200 and length(${t.body}) <= 2000 and ${t.state} in ('received','working','fixed')`)]);

/** "This happens to me too": once per person. */
export const helpIssueVotes = pgTable("help_issue_votes", {
  issueId: uuid("issue_id").notNull().references(() => helpIssues.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.issueId, t.userId] })]);

export const helpNews = pgTable("help_news", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  /** With a drawing it stands as a card; without one as a row under "Also better". */
  picture: text("picture"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("help_news_shape", sql`length(${t.title}) between 1 and 200 and length(${t.body}) <= 2000 and (${t.picture} is null or ${t.picture} ~ '^[A-Za-z]{1,40}$')`)]);
/** Who may make an account while sign-up is by invitation (scripts/signup-list.ts). No grant for the app or worker: signup_allowed() answers yes or no. */
export const signupAllowlist = pgTable("signup_allowlist", {
  email: text("email").primaryKey(), addedBy: text("added_by").notNull(), addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("signup_allowlist_email", sql`${t.email} = lower(btrim(${t.email})) and length(${t.email}) between 3 and 320`)]);
// ---- Book a meeting (0410). Free meetings with one person of the team; the database refuses two bookings of one time. ----
export const bookingMembers = pgTable("booking_members", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  offered: boolean("offered").notNull().default(false),
  timeZone: text("time_zone").notNull(),
  hours: jsonb("hours").$type<{ from: string; to: string }[][]>().notNull(),
  hideBusy: boolean("hide_busy").notNull().default(true),
  videoProvider: text("video_provider").$type<"zoom" | "google_meet" | "other">(),
  videoLink: text("video_link"),
  waitingRoomSeen: boolean("waiting_room_seen").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.tenantId, t.userId] })]);
export const bookingDaysOff = pgTable("booking_days_off", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  fromDay: date("from_day").notNull(),
  toDay: date("to_day").notNull(),
  label: text("label").notNull().default(""),
}, (t) => [index("booking_days_off_member_idx").on(t.tenantId, t.userId)]);
export const bookingKinds = pgTable("booking_kinds", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  hostUserId: text("host_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  minutes: integer("minutes").notNull(),
  place: text("place").$type<"in_person" | "phone" | "video">().notNull(),
  address: text("address").notNull().default(""),
  directions: text("directions").notNull().default(""),
  breakMinutes: integer("break_minutes").notNull(),
  noticeHours: integer("notice_hours").notNull(),
  maxPerDay: integer("max_per_day").notNull(),
  emailBooked: boolean("email_booked").notNull().default(true),
  emailDayBefore: boolean("email_day_before").notNull().default(true),
  emailHourBefore: boolean("email_hour_before").notNull().default(true),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("booking_kinds_host_idx").on(t.tenantId, t.hostUserId)]);
export const bookings = pgTable("bookings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  kindId: uuid("kind_id").references(() => bookingKinds.id, { onDelete: "set null" }),
  /** Null once the member left or deleted the account: an owner gives the booking to somebody else. */
  hostUserId: text("host_user_id").references(() => users.id, { onDelete: "set null" }),
  kindName: text("kind_name").notNull(),
  minutes: integer("minutes").notNull(),
  place: text("place").$type<"in_person" | "phone" | "video">().notNull(),
  address: text("address").notNull().default(""),
  directions: text("directions").notNull().default(""),
  breakMinutes: integer("break_minutes").notNull(),
  /** The signed-in person who booked; null for someone without an account. */
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id"),
  /** A keyed fingerprint of the address, for the limit of open bookings. The address itself is the account's. */
  addressHash: text("address_hash").notNull(),
  name: text("name").notNull(),
  /** The address the time was held for and the number to call, sealed by the server: a person without an account has them nowhere else. */
  emailSealed: text("email_sealed"),
  phoneSealed: text("phone_sealed"),
  note: text("note"),
  /** The six-digit code that confirms the address, hashed; it lives as long as the hold. */
  codeHash: text("code_hash"),
  codeTries: integer("code_tries").notNull().default(0),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  /** The end plus the break, set by the database: what no other booking of this person may touch. */
  busyUntil: timestamp("busy_until", { withTimezone: true }),
  visitorZone: text("visitor_zone").notNull(),
  status: text("status").$type<"held" | "booked" | "cancelled">().notNull(),
  holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
  /** Raised by every move: an older signed link stops. */
  linkVersion: integer("link_version").notNull().default(1),
  requestId: uuid("request_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("bookings_request_key").on(t.tenantId, t.requestId), index("bookings_starts_idx").on(t.tenantId, t.startsAt),
  check("bookings_status", sql`${t.status} in ('held','booked','cancelled')`), check("bookings_times", sql`${t.endsAt} > ${t.startsAt}`)]);
export const bookingMails = pgTable("booking_mails", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"booked" | "day_before" | "hour_before" | "moved" | "cancelled" | "team">().notNull(),
  toWhom: text("to_whom").$type<"visitor" | "member">().notNull(),
  linkVersion: integer("link_version").notNull(),
  sendAfter: timestamp("send_after", { withTimezone: true }).notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  /** The member's own rows are also the notice in the app. */
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("booking_mails_once").on(t.bookingId, t.kind, t.toWhom, t.linkVersion), index("booking_mails_due_idx").on(t.sendAfter)]);
/** The Free plan's public ways in (0404): one period per ministry, written only by the database, and its notices to the owners. */
export const ministryIntakeNotices = pgTable("ministry_intake_notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  recipientUserId: text("recipient_user_id").notNull(),
  kind: text("kind").$type<"started" | "ending" | "ended">().notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** What a form already made (docs/plans/done-twice.md): the one-time key of a filled-in form and the record it created, so pressing again after a lost
 *  answer gets that record instead of a second one. No content is kept, only a hash of it; a row is cleared after a day. */
export const requestRepeats = pgTable("request_repeats", {
  tenantId: uuid("tenant_id").notNull().references(() => workspaces.tenantId, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  key: uuid("key").notNull(),
  kind: text("kind").notNull(),
  fingerprint: text("fingerprint").notNull(),
  resultId: uuid("result_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.userId, t.key] }), index("request_repeats_age_idx").on(t.createdAt),
  check("request_repeats_words", sql`length(${t.kind}) between 1 and 60 and length(${t.fingerprint}) = 64`)]);

/** The one clean-up schedule (0435): when each task last ran and succeeded. Written only by public.cleanup_record. */
export const cleanupTaskStatus = pgTable("cleanup_task_status", {
  task: text("task").primaryKey(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }).notNull().defaultNow(),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  failed: boolean("failed").notNull().default(false),
}, t => [check("cleanup_task_status_name", sql`${t.task} ~ '^[a-z0-9_:]{1,80}$'`)]);

/** Copies of files that were taken back and still have their stored object (0435). No name or content: only which file. */
export const cleanupFileQueue = pgTable("cleanup_file_queue", {
  tenantId: uuid("tenant_id").notNull(),
  fileId: uuid("file_id").primaryKey(),
  queuedAt: timestamp("queued_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [foreignKey({ columns: [t.tenantId, t.fileId], foreignColumns: [files.tenantId, files.id], name: "cleanup_file_queue_file_fk" }).onDelete("cascade")]);
