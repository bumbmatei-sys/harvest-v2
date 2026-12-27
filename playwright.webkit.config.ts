import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// Safari's engine, by hand only (.github/workflows/webkit.yml): the main paths as an iPhone and as Safari on a computer. The normal CI stays
// Chromium only. The specs are the same files CI runs, so nothing is loosened; what only WebKit needs is in tests/webkit.
// files and public-ministry are laid out for a computer screen (they fail the same way in Chromium at iPhone size), so they run as Safari only.
const shared = ["sign-in-kit", "task-new-form", "form-page", "date-field", "published-page", "event-guests", "church-listing", "bookings-visitor", "bookings-team"];
const phone = ["onboarding-swipe-photo", "onboarding-first-run", "phone-app-dock", "personal-app-grid", "back-closes", "ministry-phone", "phone-create-menu", "docs-phone-editor", "short-drawers-phone",
  "fa9-in-app-files-phone", "bible-reader-phone", "reading-plans-phone", "community-phone-chat", "free-events-phone", "phone-first-paint", "church-map-failed"];
const computer = ["files", "public-ministry", "sign-in-double-submit", "desktop-menu", "unified-nav-desktop", "date-field-zones", "docs", "community-chat", "community-dm", "article-page", "map-tiles"];
const specs = (names: string[]) => new RegExp(`(tests/e2e/(${names.join("|")})|tests/webkit/[a-z-]+)\\.spec\\.ts$`);

export default defineConfig({
  ...base, testDir: "./tests",
  projects: [
    // In WebKit a page the service worker controls sends its requests past Playwright's interception, so the specs that hold or fail a request
    // would test nothing. The worker is blocked for them and left on for the offline spec, which is about it.
    { name: "iphone", testMatch: specs([...shared, ...phone]), use: { ...devices["iPhone 14"], serviceWorkers: "block" } },
    { name: "safari", testMatch: specs([...shared, ...computer]), use: { ...devices["Desktop Safari"], serviceWorkers: "block" } },
    { name: "iphone-offline", testMatch: /tests\/e2e\/offline\.spec\.ts$/, use: { ...devices["iPhone 14"] } },
  ],
});
