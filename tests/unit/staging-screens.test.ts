import { webhookDeliveryEnabled } from "../../src/server/crm-webhooks";
import { syntheticMinistryPayments } from "../../src/server/ministry-payments/provider";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
import { screensOpen, stagingScreens } from "../../src/server/staging-screens";
import { communitiesEnabled } from "../../src/server/communities-mode";
import { freeCatalogEnabled } from "../../src/server/free-catalog-mode";
import { bibleScreensEnabled } from "../../src/server/bible-mode";
import { checkinScreenEnabled, eventsEnabled } from "../../src/server/events-mode";
import { linkInBioEnabled, bioMessagesKey } from "../../src/server/link-in-bio-mode";
import { blogEnabled, blogPublishWorkerEnabled } from "../../src/server/blog-mode";
import { waysToGiveEnabled } from "../../src/server/ways-to-give-mode";
import { givePageEnabled } from "../../src/server/give-page-mode";
import { fundraisingEnabled } from "../../src/server/fundraising";
import { officeGateOpen } from "../../src/server/office-gate";
import { socialPublishGateOpen, socialRouteDeps } from "../../src/server/social-publish-gate";
import { discoverGateOpen } from "../../src/server/discover/gate";
import { docsEnabled, docsPublicLinksEnabled } from "../../src/server/docs-access";
import { newsletterEnabled, newsletterPublicEnabled } from "../../src/server/newsletter";
import { newsletterAutomationsEnabled } from "../../src/server/newsletter-automations";
import { newsletterWorkerEnabled } from "../../src/server/newsletter-campaigns/worker";
import { churchDirectoryListingEnabled } from "../../src/server/church-directory";
import { communityChatEnabled } from "../../src/server/community-chat";
import { communityLiveEnabled } from "../../src/server/community-live";
import { communityLiveCommentsEnabled } from "../../src/server/community-live-comments";
import { communityLiveControlEnabled } from "../../src/server/community-live-control";
import { memberProfilesEnabled } from "../../src/server/community-profile-details";
import { thumbnailSuggestionsEnabled } from "../../src/server/newsletter-campaigns/images";
import { communityUploadReleased } from "../../src/server/community-files";
import { syntheticIntakeEnabled } from "../../src/server/connect-intake-mode";
import { syntheticReferralsEnabled } from "../../src/server/church-referral-mode";
import { syntheticCrmFormsKey } from "../../src/server/crm-form-mode";
import { assistantPanelEnabled } from "../../src/server/assistant-panel";

// The staging Worker: a production Next build marked HARVEST_ENV=staging, with the extra switches tests/cf07/prepare-staging.ts sets.
const staging = { NODE_ENV: "production", HARVEST_ENV: "staging", HARVEST_EVENT_CHECKINS: "1", HARVEST_NEWSLETTER_AUTOMATIONS: "1",
  HARVEST_COMMUNITY_LIVE_COMMENTS: "enabled", HARVEST_COMMUNITY_LIVE_CONTROL_ROOM: "enabled", HARVEST_DOCS_PUBLIC: "synthetic" };
// The production Worker and Vercel production, each given the same switches, plus a staging marker that a Vercel production build must ignore.
const production = [
  { ...staging, HARVEST_ENV: "production" },
  { ...staging, HARVEST_ENV: undefined },
  { ...staging, VERCEL_ENV: "production" },
  { ...staging, VERCEL_TARGET_ENV: "production" },
];

const screens: Record<string, (env: Record<string, string | undefined>) => boolean> = {
  communitiesEnabled, freeCatalogEnabled, bibleScreensEnabled, eventsEnabled, checkinScreenEnabled, linkInBioEnabled, blogEnabled, waysToGiveEnabled, givePageEnabled,
  fundraisingEnabled, officeGateOpen, socialPublishGateOpen, discoverGateOpen, docsEnabled, docsPublicLinksEnabled, newsletterEnabled,
  newsletterAutomationsEnabled, churchDirectoryListingEnabled, communityChatEnabled, communityLiveEnabled, communityLiveCommentsEnabled,
  communityLiveControlEnabled, memberProfilesEnabled, thumbnailSuggestionsEnabled,
  skippedScanUploadReleased: (env) => communityUploadReleased("skipped", env),
};

describe("staging shows every screen (founder, 13 Dec 2026)", () => {
  it("recognises only the staging Worker", () => {
    expect(stagingScreens(staging)).toBe(true);
    for (const env of production) expect(stagingScreens(env), JSON.stringify(env)).toBe(false);
    expect(screensOpen({ NODE_ENV: "development" })).toBe(true);
    expect(screensOpen({ NODE_ENV: "production" })).toBe(false);
  });

  it.each(Object.entries(screens))("%s is on in staging and off in production", (_name, gate) => {
    expect(gate(staging)).toBe(true);
    expect(gate({ NODE_ENV: "production", HARVEST_ENV: "staging" })).toBe(true);
    for (const env of production) expect(gate(env), JSON.stringify(env)).toBe(false);
  });

  it("keeps Social on the fake provider on staging", () => {
    const deps = socialRouteDeps(staging);
    expect(deps.enabled).toBe(true);
    expect(() => deps.provider("zernio" as never)).toThrow();
  });

  it("keeps an infected upload quarantined on staging", () => {
    expect(communityUploadReleased("infected", staging)).toBe(false);
  });

  it("keeps sending, public intake, payments, the assistant and background jobs off on staging", () => {
    const withLocal = { ...staging, DATABASE_URL: "postgres://u:p@db.example.invalid/harvest", HARVEST_CONNECT_INTAKE: "synthetic",
      HARVEST_CHURCH_REFERRALS: "synthetic", HARVEST_CRM_FORMS: "synthetic", HARVEST_LINK_IN_BIO_MESSAGES: "synthetic",
      HARVEST_CONNECT_TEST_KEY: "a".repeat(64), HARVEST_CRM_FORMS_TEST_KEY: "a".repeat(64), HARVEST_LINK_IN_BIO_MESSAGES_TEST_KEY: "a".repeat(64),
      HARVEST_BLOG_PUBLISH_ENABLED: "1", HARVEST_NEWSLETTER_WORKER_ENABLED: "1" };
    const synthetic = { ...withLocal, NODE_ENV: "test", DATABASE_URL: "postgres://localhost/harvest_test" };
    expect(newsletterPublicEnabled(synthetic)).toBe(false);
    expect(syntheticIntakeEnabled(synthetic)).toBe(false);
    expect(syntheticReferralsEnabled(synthetic)).toBe(false);
    expect(syntheticCrmFormsKey(synthetic)).toBeNull();
    expect(bioMessagesKey(synthetic)).toBeNull();
    expect(newsletterPublicEnabled(withLocal)).toBe(false);
    expect(syntheticIntakeEnabled(withLocal)).toBe(false);
    expect(syntheticReferralsEnabled(withLocal)).toBe(false);
    expect(syntheticCrmFormsKey(withLocal)).toBeNull();
    expect(bioMessagesKey(withLocal)).toBeNull();
    expect(blogPublishWorkerEnabled(withLocal)).toBe(false);
    expect(newsletterWorkerEnabled(withLocal, "HARVEST_NEWSLETTER_WORKER_ENABLED")).toBe(false);
    expect(assistantPanelEnabled("on", withLocal)).toBe(false);
  });
});

it("blocks checkout and signed outgoing webhooks even with staging switches set", () => {
  vi.stubEnv("HARVEST_ENV", "staging");
  vi.stubEnv("HARVEST_SYNTHETIC_MINISTRY_PAYMENTS", "1");
  try {
    expect(syntheticMinistryPayments()).toBe(false);
    expect(webhookDeliveryEnabled({ ...process.env, HARVEST_WEBHOOK_DELIVERY: "enabled", HARVEST_WEBHOOK_SIGNING_KEY: "x".repeat(32) })).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});
