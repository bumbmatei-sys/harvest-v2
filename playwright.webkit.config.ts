import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// Safari's engine, by hand only (.github/workflows/webkit.yml): the main paths as an iPhone and as Safari on a computer. The normal CI stays
// Chromium only. The specs are the same files CI runs, so nothing is loosened; what only WebKit needs is in tests/webkit.
const shared = ["sign-in-kit", "task-new-form", "form-page", "date-field", "files", "public-ministry", "published-page", "event-guests", "church-listing"];
const phone = ["phone-app-dock", "personal-app-grid", "back-closes", "ministry-phone", "phone-create-menu", "docs-phone-editor", "short-drawers-phone",
  "fa9-in-app-files-phone", "bible-reader-phone", "reading-plans-phone", "community-phone-chat", "free-events-phone", "phone-first-paint", "church-map-failed", "offline"];
const computer = ["sign-in-double-submit", "desktop-menu", "unified-nav-desktop", "date-field-zones", "docs", "community-chat", "community-dm", "article-page", "map-tiles"];
const specs = (names: string[]) => new RegExp(`(tests/e2e/(${names.join("|")})|tests/webkit/[a-z-]+)\\.spec\\.ts$`);

export default defineConfig({
  ...base, testDir: "./tests",
  projects: [
    { name: "iphone", testMatch: specs([...shared, ...phone]), use: { ...devices["iPhone 14"] } },
    { name: "safari", testMatch: specs([...shared, ...computer]), use: { ...devices["Desktop Safari"] } },
  ],
});
