import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../database";

let fixture: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { fixture = await testDatabase(); }, 120_000);
afterAll(async () => { await fixture?.close(); });

// These columns are covered by the subject's export, the Connect subject-rights
// capability. The catalog also catches SQL-only tables.
const exported = {
    // Book a meeting (0410): the meetings a person booked, and a member's own settings, meetings and days off.
    booking_days_off: "user_id",
    booking_kinds: "host_user_id",
    booking_members: "user_id",
    bookings: "user_id",
    blog_album_photos: "added_by",
    blog_hearts: "user_id", blog_team_photos: "user_id",
    blog_posts: "created_by",
    // The project links the account made (0295).
    campaign_links: "created_by",
    // Project reports the account started or finished (0331).
    campaign_reports: "created_by finished_by",
    catalog_enrolments: "user_id",
    catalog_notes: "user_id",
    personal_notes: "user_id",
    personal_bible_saved: "user_id",
    personal_pins: "user_id",
    legal_acceptances: "user_id",
    // Help: the reports, their messages and "me too" go into the download; a staff answer's author is detached.
    help_reports: "user_id",
    help_issue_votes: "user_id",
    help_messages: "author_id",
    personal_reading_plans: "user_id",
    personal_saved_plans: "user_id",
    // The unfinished ministry questions of the account (deleted with it) and the "Tell me when it opens" it asked for (detached).
    onboarding_resume: "user_id",
    plan_wishes: "created_by",
    minister_profiles: "user_id",
    workspace_authors: "user_id",
    public_addresses: "user_id",
    minister_reports: "reporter_id",
    inquiries: "sender_id",
    inquiry_blocks: "blocker_user_id blocked_user_id",
    personal_reminders: "user_id",
    note_folders: "user_id",
    personal_prayers: "user_id",
    church_follows: "user_id",
    community_post_saves: "user_id",
    activity_reads: "user_id",
    church_listing_reports: "reporter_id",
    home_churches: "user_id",
    catalog_progress: "user_id",
    catalog_reviews: "user_id",
    community_applications: "user_id",
    community_challenge_members: "user_id",
    community_comments: "author_id",
    community_dm_messages: "author_id",
    community_files: "uploader_id",
    community_likes: "user_id",
    community_member_profiles: "user_id",
    community_member_invite_links: "user_id",
    community_member_invite_referrals: "invitee_id inviter_id",
    community_memberships: "user_id",
    community_message_reactions: "user_id",
    community_messages: "author_id",
    community_point_attendance: "user_id",
    discover_saves: "user_id",
    crm_notification_preferences: "user_id",
    notification_area_preferences: "user_id",
    office_bookmarks: "user_id",
    office_browser_settings: "user_id",
    home_layouts: "user_id",
    home_pins: "user_id",
    event_notices: "recipient_user_id",
    notification_mutes: "user_id",
    // What ministries asked the person from a follow-up, and their answers (0352).
    followup_offers: "user_id",
    // The words of a correction the person asked a ministry for, while it is open (0427).
    crm_correction_notes: "user_id",
    services: "created_by",
    service_orders: "created_by",
    community_points_hidden_members: "user_id",
    community_posts: "author_id",
    community_support_threads: "assigned_to member_id",
    church_referral_secrets: "subject_user_id",
    connect_claim_completions: "user_id",
    connect_response_subjects: "user_id",
    entitlements: "user_id",
    event_rsvps: "user_id",
    ministry_donation_receipts: "donor_id",
    ministry_payment_intents: "payer_id",
    response_account_claims: "user_id",
    sessions: "user_id",
    user_profiles: "user_id",
    users: "id",
    volunteer_assignments: "user_id",
    volunteer_availability: "user_id",
    volunteer_requests: "replacement_user_id user_id",
    // An invited person's records name their account; the invitations they accepted or are waiting on are in the download (0294).
    volunteers: "account_id user_id",
    volunteer_invitations: "accepted_by",
    volunteer_invite_blocks: "account_id",
    workspace_members: "user_id",
    workspace_ownership_offers: "from_user_id to_user_id",
};

const reviewedNotExported = {
  // Help's in-app notices say only that there is an answer or a new state; they leave with their report.
    help_notices: "user_id",
  // Authentication, access controls and internal accountability records.
    account_deletions: "user_id",
    // Which member is met (0410): the row is the visitor's booking; the member sees their meetings in the app.
    bookings: "host_user_id",
    account_erase_grants: "user_id",
    account_export_requests: "user_id",
    // Who sent an invitation is staff accountability.
    volunteer_invitations: "created_by invited_member_id",
    email_change_requests: "user_id",
    accounts: "user_id",
    ai_tool_approvals: "requested_by",
    audit_logs: "actor_id",
    // Invitation-claim audit replaces a deleted user's actor ID with a fixed marker.
    connect_contact_decrypt_audit: "actor_id",
    platform_staff_audit: "actor_id",
    workspace_ownership_grants: "actor_id",
    platform_staff: "granted_by user_id",
  // Harvest team security records, like sign-in accounts: the second check's methods and state, and who invited. Removed with the staff role.
    platform_authenticators: "user_id",
    platform_check_attempts: "user_id",
    platform_invitations: "invited_by",
    platform_passkeys: "user_id",
    platform_recovery_codes: "user_id",
    platform_second_checks: "user_id",
    // A ministry's reading plan is the ministry's publishing record; the author reference is staff attribution.
    reading_plans: "created_by",
    // One-time keys of forms already saved: an id and a hash, no content, cleared after a day (done-twice).
    request_repeats: "user_id",
    workspace_member_access: "granted_by user_id",
    // Replay receipts duplicate attendance data and are kept for idempotency.
    event_checkin_actions: "user_id",
    // Staff rate-limit counters are internal abuse controls.
    event_checkin_limits: "staff_id",
    // Staff attribution concerns another person's RSVP. The roster UUID is an internal routing identifier.
    event_rsvps: "checked_in_by checkin_user_id",
  // Which team member asked a follow-up question: staff accountability, detached when that account is deleted.
    followup_offers: "created_by",
  // Ministry social and advertising operations. Actor references record staff actions and grant no ownership of source records.
    ads_accounts: "created_by",
    ads_audience_uploads: "requested_by",
    ads_conversion_sends: "requested_by",
    ads_form_publications: "published_by",
    ads_launch_requests: "created_by reviewed_by",
    ads_lead_forms: "created_by",
    ads_operations: "actor_id",
    ads_rules: "created_by",
    social_approval_notices: "recipient_user_id",
    social_approval_settings: "updated_by",
    social_approvals: "decided_by requested_by",
    social_auto_dm_rules: "enabled_by",
    social_calendar_feeds: "user_id",
    social_connections: "created_by",
    social_drafts: "created_by review_by",
    social_inbox_reads: "reader_id",
    social_inbox_scan_items: "reader_id",
    social_inbox_items: "assignee_id",
    social_inbox_notes: "author_id",
    social_inbox_replies: "actor_id",
    social_posts: "created_by",
    social_schedules: "created_by",
  // Ministry plan history. The actor is the owner who changed the plan (ministry admin audit, the same accountability record as the audit log). It is not
  // personal export data, and it grants no access to the owner's other records.
    ministry_plan_changes: "actor_id",
  // Which team member shortlisted a minister for the ministry: a ministry record, detached (set to null) when the account is deleted.
    minister_shortlists: "added_by",
  // Ministry publishing or collaboration records. Creator, editor and access references may identify staff or collaborators.
    bio_files: "uploader_id",
    bio_pages: "created_by",
    blog_posts: "scheduled_by updated_by",
    blog_settings: "created_by",
    // author_user_id (0322) is which member an item shows; it means nothing without that person's own workspace_authors row, which is exported and deleted.
    catalog_items: "author_user_id created_by",
    catalog_reviews: "hidden_by",
    doc_attachments: "attached_by",
    doc_comments: "assignee_id author_id resolved_by",
    doc_favorites: "user_id",
    doc_folders: "owner_id",
    doc_links: "created_by",
    doc_notifications: "actor_id user_id",
    doc_page_shares: "created_by owner_id user_id",
    doc_page_versions: "created_by",
    doc_pages: "created_by updated_by",
    doc_shares: "created_by owner_id user_id",
    doc_templates: "created_by updated_by",
    docs: "owner_id",
    files: "owner_id",
    // Addresses that may sign up while sign-up is by invitation (0398): a staff list with the name of who added each, no account key.
    signup_allowlist: "added_by",
    // The virus check of a ministry's upload (0400): a check record; it keeps the account id and file name, as the file's own row does.
    file_scans: "uploader_id",
  // Shared ministry records and operational actor references. Exporting the source row could disclose another person’s data.
    campaign_boards: "created_by",
    // Who pressed delete on a ministry: the owner's act, kept until the ministry is erased.
    ministry_closings: "closed_by",
    campaign_budget_lines: "created_by",
    campaign_checklist_items: "done_by",
    campaign_draft_assignments: "user_id",
    campaign_draft_invitations: "accepted_by created_by user_id",
    campaign_drafts: "created_by",
    campaign_event_links: "created_by",
    campaign_expenses: "recorded_by",
    ministry_expenses: "recorded_by",
    campaign_files: "uploader_id",
    campaign_followup_team: "added_by user_id",
    campaign_milestones: "created_by reached_by",
    campaign_response_consents: "recorded_by",
    campaign_response_links: "created_by published_by",
    campaign_tasks: "assignee_id completed_by created_by",
    campaigns: "owner_user_id",
    // Referral accountability and notice routing are staff records; account deletion detaches them.
    church_referral_audit: "actor_id liaison_user_id",
    church_referral_invites: "sender_user_id",
    church_referral_liaisons: "assigned_by user_id",
    church_referral_notices: "recipient_user_id",
    church_referrals: "sender_user_id",
    church_network_links: "accepted_by requested_by unlinked_by",
    communities: "created_by",
    connect_landing_versions: "published_by",
    entitlements: "granted_by revoked_by",
    event_files: "uploader_id",
    community_picture_files: "uploader_id",
    reading_plan_cover_files: "uploader_id",
    events: "created_by",
    form_versions: "created_by published_by",
    forms: "created_by",
    fundraising_campaigns: "created_by",
    fundraising_files: "uploader_id",
    fundraising_pages: "created_by",
    fundraising_pledges: "created_by",
    giving_contact_links: "created_by",
    giving_ledger_entries: "confirmed_by",
    giving_methods: "created_by",
    // Operational bell state for ministry staff, erased with the recipient membership.
    giving_reminders: "recipient_user_id",
    // The owner's Free plan notices (0404), deleted with the account.
    ministry_intake_notices: "recipient_user_id",
    giving_reports: "resolved_by",
    giving_standing: "changed_by",
    privacy_notice_versions: "created_by",
    workspace_invitations: "accepted_by created_by",
    workspaces: "created_by",
  // Community operations, moderation, delivery and counterpart references. Subject-authored content is projected separately.
    community_appeals: "decided_by user_id",
    community_applications: "decided_by",
    community_channel_members: "added_by user_id",
    community_channel_reads: "user_id",
    community_view_presence: "user_id",
    // Transient viewer presence, removed with its membership or by the retention worker.
    community_live_heartbeats: "user_id",
    recent_items: "user_id",
    crm_contact_stars: "user_id",
    community_channels: "created_by",
    community_comments: "removed_by",
    community_dm_blocks: "blocked_id blocker_id",
    community_dm_conversations: "last_sender_id staff_engaged_by started_by",
    community_dm_messages: "deleted_by",
    community_dm_participants: "user_id",
    community_email_deliveries: "recipient_id",
    community_exits: "user_id",
    // Harvest staff takedown (0184): staff decisions and a ministry's review request, ministry and staff records like giving_reports.
    community_harvest_reports: "resolved_by",
    community_invites: "created_by redeemed_by",
    community_live_events: "created_by",
    community_messages: "deleted_by pinned_by",
    community_moderation_actions: "actor_id subject_user_id",
    community_notifications: "actor_id recipient_id",
    community_posts: "removed_by",
    community_reports: "decided_by reporter_id",
    community_takedown_appeals: "created_by decided_by",
    community_takedowns: "changed_by",
    community_warnings: "issued_by user_id",
    discover_controls: "reviewed_by updated_by",
    discover_ministry_standing: "set_by",
    discover_review_events: "reviewer",
    discover_reports: "reporter_id resolved_by",
  // Ministry CRM or newsletter records. Staff and contact identities are part of a ministry-controlled record.
    companies: "created_by",
    contact_company_links: "created_by",
    contact_consents: "recorded_by",
    contacts: "form_owner_id",
    crm_associations: "created_by",
    crm_deal_stage_moves: "moved_by",
    crm_field_definitions: "created_by",
    crm_field_values: "updated_by",
    crm_form_publications: "published_by",
    crm_form_responses: "owner_id",
    crm_imports: "created_by",
    crm_notes: "created_by",
    crm_notifications: "actor_user_id recipient_user_id",
    crm_pipeline_stages: "created_by",
    crm_pipelines: "created_by",
    crm_rights_requests: "handler_id",
    crm_saved_views: "created_by owner_user_id",
    crm_task_subtasks: "done_by",
    crm_tasks: "assignee_user_id completed_by created_by",
    followup_cases: "assignee_id",
    crm_webhook_endpoints: "created_by",
    newsletter_audiences: "created_by",
    task_projects: "created_by",
    newsletter_automations: "created_by",
    newsletter_campaigns: "created_by",
    newsletter_import_provenance: "created_by",
    newsletter_lists: "created_by",
    newsletter_segments: "created_by",
    newsletter_signup_forms: "created_by",
    newsletter_subscribers: "created_by",
    opportunities: "created_by owner_user_id",
  // Connected provider records and external or shared mailbox participants. Credentials and remote references are excluded.
    office_calendar_events: "owner_user_id",
    office_connect_attempts: "owner_user_id",
    office_connections: "owner_user_id",
    office_contact_references: "owner_user_id",
    // Accounts still to be disconnected at the provider: internal and short-lived, holding only provider references.
    office_releases: "owner_user_id",
    office_thread_markers: "owner_user_id",
};

const notYetExported = {
    // Synthetic-only and hard-disabled. Account deletion already deletes the person's prayers; author export (both) and erasure of comments must be wired before activation.
    community_live_comments: "author_id",
    community_live_prayers: "author_id",
    // The person's own Assistant chats (0169). Export is deferred in AI-1b.
    ai_conversations: "owner_id",
    ai_message_parts: "owner_id",
    ai_messages: "owner_id",
    ai_run_events: "owner_id",
    ai_runs: "owner_id",
    ai_submission_usage: "owner_id",
    ai_usage_reservations: "owner_id",
};

// Text "_by" columns that name a worker or process, not a person.
const notUserLinked = {
    jobs: "locked_by",
};

function subjects(mapping: Record<string, string>) {
  return Object.entries(mapping).flatMap(([table, columns]) => columns.split(" ").map(column => `${table}.${column}`));
}

it("requires an export or a recorded review for every user-linked column", async () => {
  const { rows } = await fixture.admin.query<{ subject_column: string }>(`
SELECT c.relname || '.' || a.attname AS subject_column
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND a.attnum > 0 AND NOT a.attisdropped
  AND (a.attname ~ '(^|_)user_id$'
    -- Staff actor columns ("created_by", "reviewed_by", ...) are often plain text with no foreign key.
    -- So are people named by role ("actor_id", "assignee_id", ...).
    OR (a.atttypid IN ('text'::regtype, 'uuid'::regtype) AND (a.attname ~ '_by$'
      OR a.attname ~ '(^|_)(actor|assignee|author|owner|reviewer|recipient|reporter|reader|uploader|handler|donor|payer|blocker|blocked)_id$'))
    OR (c.relname = 'discover_review_events' AND a.attname = 'reviewer')
    -- This subject is linked through the composite community membership key.
    OR (c.relname = 'community_member_invite_referrals' AND a.attname = 'inviter_id')
    OR (c.relname = 'community_support_threads' AND a.attname = 'member_id')
    OR (c.relname = 'users' AND a.attname = 'id')
    OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint f WHERE f.conrelid = c.oid AND f.contype = 'f'
      AND f.confrelid = 'public.users'::regclass AND a.attnum = ANY(f.conkey)))
ORDER BY 1
  `);
  const actual = rows.map(row => row.subject_column);
  const classified = [...subjects(exported), ...subjects(reviewedNotExported), ...subjects(notYetExported), ...subjects(notUserLinked)];
  expect(classified.toSorted()).toEqual(actual.toSorted());
});

// The user-column check above cannot find email-only guests, linked contacts,
// pseudonymous recipients, content snapshots, or tables with no account key.
// Every current base table must have an explicit entry. Classifications refer
// to the intended contents. Shared free-text fields may carry incidental data.
const tablesWithoutClassifiedUserColumns = [
  // Help: pictures belong to a report and leave with it; known issues and news are Harvest's own words.
  "help_pictures",
  "help_issues",
  "help_news",
  // Book a meeting (0410): what is to be sent for a booking and when; the addresses are read from the accounts at sending.
  "booking_mails",
    "ministry_first_steps",
  // One month of the staff totals report (0374): counts already suppressed; no person or ministry.
  "platform_first_week_months",
  // The deletion record for restores (0305, policy pack section 4a). Its id columns have no foreign key and hold account ids for some kinds; it
  // is used only to do a deletion again after a restore, never for reports, support or export, and leaves the database once exported.
  "restore_journal",
  // One row naming the current life of the database; no person.
  "restore_epoch",
  "public_address_holds",
  // Account, credentials and abuse-control metadata.
  "otp_cooldowns",
  "rate_limits",
  "verifications",
  // People, consent and ministry records.
  "ads_leads",
  "campaign_report_money",
  "bio_messages",
  // The plan of a ministry: no person is named (the owner who last changed it is in ministry_plan_changes).
  "ministry_plans",
  "campaign_response_contact_methods",
  "campaign_responses",
  "community_comment_revisions",
  "community_dm_report_evidence",
  "community_email_feedback",
  "community_email_suppressions",
  "community_live_notes",
  "community_post_details",
  "community_post_revisions",
  "connect_consent_origins",
  "connect_intake_events",
  "connect_intake_limits",
  "connect_intake_receipts",
  "connect_invitation_flows",
  "connect_invitations",
  "contact_first_sources",
  "contact_form_sources",
  "contact_identifiers",
  "contact_identifiers_unsealed",
  "contact_source_events",
  "crm_contact_restrictions",
  "crm_import_rows",
  "crm_webhook_deliveries",
  "discover_listings",
  "event_join_links",
  "external_webhook_events",
  "giving_receipt_numbers",
  "giving_recurrences",
  "giving_statement_rows",
  "ministry_locations",
  "ministry_payment_accounts",
  "ministry_payment_events",
  "ministry_payment_ledger",
  "ministry_profile_fields",
  "newsletter_automation_click_links",
  "newsletter_automation_clicks",
  "newsletter_automation_log",
  "newsletter_automation_runs",
  "newsletter_brand_kits",
  "newsletter_callback_receipts",
  "newsletter_campaign_revisions",
  "newsletter_click_links",
  "newsletter_clicks",
  "newsletter_deliveries",
  "newsletter_form_signups",
  "newsletter_identities",
  "newsletter_intake_limits",
  "newsletter_preference_tokens",
  "newsletter_signup_challenges",
  "newsletter_subscriptions",
  "newsletter_suppressions",
  "newsletter_template_revisions",
  "outbox_events",
  "retention_contact_reviews",
  "social_auto_dm_jobs",
  // HMAC-SHA256 recipient hashes per (tenant_id, connection_id) for STOP opt-out suppression (0433); no user_id or raw PII/handles.
  "social_auto_dm_opt_outs",
  "social_inbox_hours",
  "social_inbox_saved_replies",
  // A removed ministry account still to be taken off the network: no person in it.
  "social_releases",
  "social_webhook_events",
  "webhook_resource_states",
  // Licensed reference text and edition metadata have no account relationship.
  "bible_books",
  "bible_chapters",
  "bible_languages",
  "bible_verses",
  "bible_versions",
  // Shared configuration, aggregate counters and operational tables.
  "ads_ad_sets",
  "ads_ads",
  "ads_alerts",
  "ads_audiences",
  "ads_campaigns",
  "ads_conversion_destinations",
  "ads_results",
  "ads_rule_runs",
  "ads_webhook_events",
  "automation_runs",
  "automation_steps",
  "bio_clicks",
  "bio_gallery_cleanup_runs",
  "cleanup_file_queue",
  "cleanup_task_status",
  "bio_page_views",
  "bio_quotas",
  "bio_receipts",
  "blog_external_assets",
  "blog_external_deliveries",
  "blog_external_destinations",
  "blog_external_jobs",
  "blog_external_scope_tokens",
  "campaign_response_link_codes",
  "campaign_scan_days",
  "catalog_asset_grants",
  "catalog_files",
  "catalog_landings",
  "catalog_lesson_attachments",
  "catalog_lessons",
  "catalog_levels",
  "catalog_sections",
  "church_directory_entries",
  "church_referral_limits",
  "church_referral_pause",
  "church_referral_retention_status",
  "community_categories",
  "community_challenges",
  "platform_challenges",
  "community_chat_purge_runs",
  "community_chat_state",
  "community_daily_counts",
  "community_email_feedback_grants",
  "community_event_links",
  // Where a draft came from (record ids and a fingerprint); no person.
  "linked_drafts",
  "event_public_pages",
  // The rule of a repeating event (how often, until when); no person.
  "event_series",
  "community_event_replays",
  "community_harvest_report_quotas",
  "community_live_donation_links",
  "community_point_settings",
  "community_product_links",
  "connect_community_join_counts",
  "connect_course_settings",
  "connect_landing_states",
  "connect_retention_runs",
  "crm_form_addresses",
  "crm_form_quotas",
  "crm_form_receipts",
  "crm_rights_retention_runs",
  "event_pass_signing_key",
  "giving_receipt_settings",
  "giving_report_quotas",
  "giving_statement_mappings",
  "ministry_payment_grants",
  "ministry_payment_onboarding",
  "ministry_payment_prices",
  "ministry_profile_read_grants",
  "ministry_profiles",
  "newsletter_archived_counts",
  "newsletter_audience_snapshots",
  "newsletter_automation_click_counts",
  "newsletter_campaign_lists",
  "newsletter_campaign_segments",
  "newsletter_click_counts",
  "newsletter_connections",
  "newsletter_growth_scans",
  "newsletter_retention_runs",
  "newsletter_sender_rate_limits",
  "newsletter_ses_tenants",
  "newsletter_settings",
  "newsletter_templates",
  "retention_rule_runs",
  "retention_rule_status",
  // The Free plan's one period per ministry (0404): dates and counts, no person.
  "ministry_intake_grace",
  "roles",
  "social_analytics_accounts",
  "social_analytics_posts",
  "social_analytics_refresh",
  "social_analytics_times",
  "social_inbox_item_labels",
  "social_inbox_labels",
  "social_post_media_grants",
  "service_parts", "service_shared_parts",
  "volunteer_roles",
  "volunteer_roster_grants",
  "volunteer_slots",
  "worker_job_leases",
  "worker_job_receipts",
];

it("requires a privacy review entry for every migrated table", async () => {
  const { rows } = await fixture.admin.query<{ table_name: string }>(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `);
  const tables = new Set([
    ...Object.keys(exported), ...Object.keys(reviewedNotExported),
    ...Object.keys(notYetExported), ...Object.keys(notUserLinked),
    ...tablesWithoutClassifiedUserColumns,
  ]);
  expect([...tables].toSorted()).toEqual(rows.map(({ table_name }) => table_name).toSorted());
});
