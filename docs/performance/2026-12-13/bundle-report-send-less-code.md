# Client JavaScript per route (2026-12-13, commit 28321fa250fa)

First load = every JS file the page's client components can need (upper bound; lazy chunks excluded). Page only = what the page adds on top of
the chunks every ministry page shares (for /workspaces pages) or the root chunks (others): on an in-app section change, roughly what is
downloaded and parsed new if not already cached. Brotli is what Cloudflare sends.

Root (framework + app bootstrap, every page): 109.1 kB brotli, 441.5 kB raw.
Ministry shell (shared by all 115 /workspaces/[tenantId] pages, root included): 340.1 kB brotli, 1315.2 kB raw.

## Heaviest first loads

| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |
|---|---|---|---|---|---|
| `/workspaces/[tenantId]/docs/[docId]` | 666.3 kB | 790.9 kB | 2548.7 kB | 326.3 kB | 1233.5 kB |
| `/workspaces/[tenantId]/blog/[postId]` | 643.1 kB | 763.4 kB | 2429.5 kB | 303.0 kB | 1114.4 kB |
| `/workspaces/[tenantId]/products/new/[kind]` | 611.7 kB | 704.9 kB | 2309.8 kB | 271.6 kB | 994.7 kB |
| `/workspaces/[tenantId]/products/[itemId]` | 610.5 kB | 703.6 kB | 2307.2 kB | 270.4 kB | 992.0 kB |
| `/workspaces/[tenantId]/discover/communities/[slug]/[[...path]]` | 569.8 kB | 677.7 kB | 2151.8 kB | 229.7 kB | 836.6 kB |
| `/workspaces/[tenantId]/communities/joined/[slug]/[[...path]]` | 553.5 kB | 659.5 kB | 2104.0 kB | 213.4 kB | 788.9 kB |
| `/workspaces/[tenantId]/link-in-bio/messages` | 461.2 kB | 531.0 kB | 1743.6 kB | 121.1 kB | 428.4 kB |
| `/workspaces/[tenantId]/social/compose` | 461.2 kB | 531.1 kB | 1740.0 kB | 121.1 kB | 424.9 kB |
| `/workspaces/[tenantId]/events/[eventId]/roster` | 457.7 kB | 526.4 kB | 1744.0 kB | 117.6 kB | 428.8 kB |
| `/workspaces/[tenantId]/link-in-bio` | 453.7 kB | 522.6 kB | 1716.3 kB | 113.6 kB | 401.1 kB |
| `/courses/[slug]/learn` | 448.9 kB | 540.2 kB | 1716.1 kB | 339.8 kB | 1274.7 kB |
| `/workspaces/[tenantId]/communities/[communityId]/edit` | 448.5 kB | 517.9 kB | 1734.2 kB | 108.5 kB | 419.0 kB |
| `/workspaces/[tenantId]/social/ads/leads/forms/[formId]` | 446.7 kB | 514.2 kB | 1703.5 kB | 106.7 kB | 388.4 kB |
| `/workspaces/[tenantId]/crm/people/[contactId]/statements/[year]` | 436.4 kB | 503.0 kB | 1676.8 kB | 96.4 kB | 361.7 kB |
| `/workspaces/[tenantId]/crm/people/[contactId]` | 432.5 kB | 498.6 kB | 1662.8 kB | 92.4 kB | 347.6 kB |
| `/workspaces/[tenantId]/newsletter/campaigns/[campaignId]` | 432.4 kB | 497.9 kB | 1651.2 kB | 92.3 kB | 336.0 kB |
| `/workspaces/[tenantId]/newsletter/automations/[automationId]` | 423.9 kB | 488.0 kB | 1617.6 kB | 83.8 kB | 302.4 kB |
| `/communities/[slug]/(member)/posts/[postId]` | 420.8 kB | 508.9 kB | 1615.3 kB | 311.7 kB | 1173.8 kB |
| `/workspaces/[tenantId]/crm/forms/[formId]` | 419.3 kB | 482.9 kB | 1608.9 kB | 79.2 kB | 293.8 kB |
| `/workspaces/[tenantId]/newsletter/forms/[formId]` | 418.7 kB | 482.2 kB | 1603.7 kB | 78.7 kB | 288.5 kB |
| `/workspaces/[tenantId]/crm/companies/[companyId]` | 415.0 kB | 478.5 kB | 1594.7 kB | 74.9 kB | 279.5 kB |
| `/workspaces/[tenantId]/social/ads/new` | 413.4 kB | 478.0 kB | 1603.7 kB | 73.4 kB | 288.6 kB |
| `/workspaces/[tenantId]/social/planner` | 408.5 kB | 470.9 kB | 1549.6 kB | 68.4 kB | 234.4 kB |
| `/workspaces/[tenantId]/social/publish` | 408.5 kB | 470.9 kB | 1549.6 kB | 68.4 kB | 234.4 kB |
| `/communities/[slug]/(member)/moderation` | 408.0 kB | 494.6 kB | 1576.0 kB | 298.9 kB | 1134.5 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/boards` | 404.4 kB | 466.0 kB | 1545.4 kB | 64.4 kB | 230.3 kB |
| `/workspaces/[tenantId]/giving/fundraising/[fundraisingId]` | 403.9 kB | 466.3 kB | 1542.3 kB | 63.9 kB | 227.2 kB |
| `/workspaces/[tenantId]/discover/courses/[slug]` | 399.8 kB | 461.0 kB | 1525.1 kB | 59.7 kB | 209.9 kB |
| `/workspaces/[tenantId]/discover/products/[slug]` | 399.8 kB | 461.0 kB | 1525.1 kB | 59.7 kB | 209.9 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/landing` | 398.7 kB | 459.8 kB | 1532.4 kB | 58.6 kB | 217.2 kB |

## Main screens

| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |
|---|---|---|---|---|---|
| `/workspaces/[tenantId]/home` | 354.2 kB | 409.8 kB | 1365.4 kB | 14.1 kB | 50.2 kB |
| `/workspaces/[tenantId]/crm/people` | 375.2 kB | 433.7 kB | 1450.1 kB | 35.1 kB | 135.0 kB |
| `/workspaces/[tenantId]/crm/pipelines` | 382.2 kB | 441.0 kB | 1462.5 kB | 42.2 kB | 147.3 kB |
| `/workspaces/[tenantId]/campaigns` | 347.7 kB | 402.5 kB | 1343.0 kB | 7.6 kB | 27.8 kB |
| `/workspaces/[tenantId]/campaigns/new` | 353.3 kB | 408.9 kB | 1359.9 kB | 13.3 kB | 44.7 kB |
| `/workspaces/[tenantId]/campaigns/drafts/[draftId]` | 395.1 kB | 456.0 kB | 1517.5 kB | 55.0 kB | 202.3 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]` | 369.1 kB | 426.6 kB | 1420.9 kB | 29.0 kB | 105.7 kB |
| `/workspaces/[tenantId]/communities` | 361.7 kB | 418.4 kB | 1397.2 kB | 21.6 kB | 82.1 kB |
| `/workspaces/[tenantId]/courses` | 368.4 kB | 426.0 kB | 1410.2 kB | 28.3 kB | 95.0 kB |
| `/workspaces/[tenantId]/social/planner` | 408.5 kB | 470.9 kB | 1549.6 kB | 68.4 kB | 234.4 kB |
| `/workspaces/[tenantId]/social/inbox` | 383.7 kB | 443.9 kB | 1479.0 kB | 43.6 kB | 163.8 kB |
| `/workspaces/[tenantId]/newsletter` | 340.6 kB | 394.7 kB | 1316.2 kB | 0.5 kB | 1.0 kB |
| `/workspaces/[tenantId]/calendar` | 395.2 kB | 456.7 kB | 1512.5 kB | 55.1 kB | 197.3 kB |
| `/workspaces/[tenantId]/events` | 362.9 kB | 419.5 kB | 1396.6 kB | 22.8 kB | 81.4 kB |
| `/workspaces/[tenantId]/settings` | 356.0 kB | 412.0 kB | 1369.8 kB | 16.0 kB | 54.6 kB |
| `/workspaces/[tenantId]/docs` | 389.1 kB | 449.0 kB | 1495.7 kB | 49.0 kB | 180.6 kB |
| `/workspaces/[tenantId]/link-in-bio` | 453.7 kB | 522.6 kB | 1716.3 kB | 113.6 kB | 401.1 kB |

## What the ministry shell carries (parsed, minified)

| Package or folder | Parsed | gzip |
|---|---|---|
| next | 462.8 kB | 180.8 kB |
| zod | 96.5 kB | 29.1 kB |
| src/lib/theme-registry | 73.8 kB | 12.0 kB |
| src/components/app-shell | 59.1 kB | 17.4 kB |
| lucide-react | 44.0 kB | 30.3 kB |
| use-intl | 38.9 kB | 12.3 kB |
| react-hook-form | 38.5 kB | 13.2 kB |
| sonner | 33.7 kB | 9.2 kB |
| better-auth | 30.7 kB | 11.4 kB |
| tailwind-merge | 26.6 kB | 8.2 kB |
| src/lib/navigation | 26.3 kB | 6.7 kB |
| @radix-ui/react-select | 19.1 kB | 6.6 kB |
| @floating-ui/dom | 18.0 kB | 7.1 kB |
| src/i18n/errors | 18.0 kB | 6.2 kB |
| @radix-ui/react-dropdown-menu | 17.9 kB | 5.3 kB |
| src/components/illustration/illustration | 16.1 kB | 4.0 kB |
| @radix-ui/react-scroll-area | 13.5 kB | 4.2 kB |
| cmdk | 11.4 kB | 4.3 kB |
| src/components/ui/sidebar | 10.8 kB | 3.1 kB |
| react-remove-scroll | 10.5 kB | 4.0 kB |
| @radix-ui/react-dialog | 10.4 kB | 3.9 kB |
| @radix-ui/react-collection | 8.2 kB | 2.9 kB |
| @radix-ui/react-tooltip | 8.2 kB | 3.0 kB |
| @radix-ui/react-slot | 8.0 kB | 3.7 kB |
| @radix-ui/react-popper | 7.9 kB | 3.4 kB |

### /workspaces/[tenantId]/home: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/home/edit-home | 5.7 kB | 2.3 kB |
| @radix-ui/react-roving-focus | 4.1 kB | 1.8 kB |
| next | 3.5 kB | 2.2 kB |
| src/components/ui/sheet | 3.4 kB | 1.1 kB |
| src/components/home/home-notifications | 2.8 kB | 1.3 kB |
| @radix-ui/react-toggle-group | 2.4 kB | 1.0 kB |
| src/components/ui/item | 2.3 kB | 0.9 kB |
| lucide-react | 2.3 kB | 1.8 kB |
| @radix-ui/react-avatar | 2.2 kB | 1.1 kB |
| src/components/ui/avatar | 2.0 kB | 0.6 kB |
| src/components/ui/toggle-group | 1.9 kB | 0.8 kB |
| src/components/ui/button | 1.9 kB | 0.8 kB |
| src/components/home/home-giving-card | 1.8 kB | 0.9 kB |
| src/components/ui/empty | 1.5 kB | 0.6 kB |
| src/components/ui/card | 1.5 kB | 0.5 kB |

### /workspaces/[tenantId]/crm/people: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/crm/list-toolbar | 28.0 kB | 7.7 kB |
| src/components/crm/record-grid | 10.3 kB | 4.0 kB |
| src/components/crm/view-menu | 7.2 kB | 2.4 kB |
| lucide-react | 6.5 kB | 4.9 kB |
| src/lib/crm-fields | 5.5 kB | 2.1 kB |
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| @radix-ui/react-dialog | 5.2 kB | 1.9 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| src/components/contact-form | 4.0 kB | 1.5 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| src/components/ui/alert-dialog | 3.1 kB | 0.9 kB |
| src/components/ui/dialog | 2.7 kB | 1.0 kB |
| src/lib/contact-input | 2.5 kB | 1.0 kB |

### /workspaces/[tenantId]/crm/pipelines: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/crm/deals | 18.8 kB | 7.1 kB |
| @dnd-kit/sortable | 6.4 kB | 2.7 kB |
| src/components/board/kanban-board | 6.2 kB | 2.6 kB |
| @radix-ui/react-dialog | 5.2 kB | 1.9 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| next | 3.8 kB | 2.4 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| src/components/ui/sheet | 3.4 kB | 1.1 kB |
| @dnd-kit/utilities | 3.2 kB | 1.3 kB |
| lucide-react | 3.1 kB | 2.2 kB |
| src/components/ui/dialog | 2.7 kB | 1.0 kB |

### /workspaces/[tenantId]/campaigns: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| src/components/campaigns/campaign-phone-list | 3.2 kB | 1.5 kB |
| src/components/side-pane/side-pane-context | 2.4 kB | 1.2 kB |
| src/components/ui/button | 1.9 kB | 0.8 kB |
| @radix-ui/react-progress | 1.8 kB | 0.9 kB |
| src/components/ui/empty | 1.5 kB | 0.6 kB |
| src/components/ui/card | 1.5 kB | 0.5 kB |
| lucide-react | 1.3 kB | 1.0 kB |
| src/components/ui/badge | 1.3 kB | 0.6 kB |
| src/components/discover/discover-chips | 1.2 kB | 0.6 kB |
| src/components/phone-nav/create-button | 1.1 kB | 0.6 kB |
| src/components/ui/input | 0.8 kB | 0.5 kB |
| src/components/empty-state | 0.8 kB | 0.5 kB |
| @radix-ui/react-separator | 0.5 kB | 0.4 kB |
| src/components/ui/progress | 0.4 kB | 0.3 kB |

### /workspaces/[tenantId]/campaigns/new: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/campaigns/campaign-type-art | 5.8 kB | 2.0 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| lucide-react | 4.5 kB | 2.7 kB |
| src/components/campaigns/campaign-phone-list | 3.2 kB | 1.5 kB |
| src/components/side-pane/side-pane-context | 2.4 kB | 1.2 kB |
| src/components/ui/button | 1.9 kB | 0.8 kB |
| @radix-ui/react-progress | 1.8 kB | 0.9 kB |
| src/components/ui/empty | 1.5 kB | 0.6 kB |
| src/components/ui/card | 1.5 kB | 0.5 kB |
| src/components/campaigns/type-cards | 1.5 kB | 0.8 kB |
| src/components/ui/badge | 1.3 kB | 0.6 kB |
| src/components/ui/alert | 1.2 kB | 0.6 kB |
| src/components/discover/discover-chips | 1.2 kB | 0.6 kB |
| src/components/phone-nav/create-button | 1.1 kB | 0.6 kB |
| src/components/campaigns/start-campaign | 0.9 kB | 0.6 kB |

### /workspaces/[tenantId]/campaigns/drafts/[draftId]: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/campaigns/campaign-wizard | 31.0 kB | 8.7 kB |
| lucide-react | 11.2 kB | 8.4 kB |
| src/components/editor/editor-shell | 11.1 kB | 3.4 kB |
| src/components/events/event-cover-picker | 7.2 kB | 2.3 kB |
| src/components/campaigns/campaign-type-art | 5.8 kB | 2.0 kB |
| src/lib/campaign-wizard | 5.8 kB | 2.0 kB |
| src/components/ui/button | 5.6 kB | 2.4 kB |
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| @radix-ui/react-dialog | 5.2 kB | 1.9 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| src/lib/campaign-wizard-form | 4.8 kB | 2.0 kB |
| src/components/stepper | 4.7 kB | 1.6 kB |
| @radix-ui/react-roving-focus | 4.1 kB | 1.8 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| src/components/ui/badge | 3.9 kB | 1.9 kB |

### /workspaces/[tenantId]/campaigns/[campaignId]: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @radix-ui/react-dialog | 5.2 kB | 1.9 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| next | 4.1 kB | 2.5 kB |
| src/components/fundraising/campaign-fundraising-card | 4.0 kB | 1.5 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/components/ui/button | 3.7 kB | 1.6 kB |
| src/lib/event-view | 3.7 kB | 1.3 kB |
| src/components/ui/select | 3.6 kB | 1.3 kB |
| @radix-ui/react-progress | 3.6 kB | 1.8 kB |
| src/components/campaigns/campaign-phone-list | 3.2 kB | 1.5 kB |
| src/components/ui/alert-dialog | 3.1 kB | 0.9 kB |
| src/components/ui/empty | 3.1 kB | 1.2 kB |
| src/components/ui/card | 3.1 kB | 1.1 kB |
| src/components/ui/dialog | 2.7 kB | 1.0 kB |

### /workspaces/[tenantId]/communities: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/data-table | 10.1 kB | 3.0 kB |
| src/components/communities/communities-table | 5.9 kB | 2.1 kB |
| @radix-ui/react-dialog | 5.2 kB | 1.9 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| src/components/ui/tabs | 3.9 kB | 1.1 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| src/components/ui/dialog | 2.7 kB | 1.0 kB |
| @radix-ui/react-tabs | 2.4 kB | 1.1 kB |
| lucide-react | 2.3 kB | 1.8 kB |
| src/components/ui/item | 2.3 kB | 0.9 kB |
| src/components/phone-nav/page-pills | 2.3 kB | 1.2 kB |
| @radix-ui/react-avatar | 2.2 kB | 1.1 kB |
| src/components/communities/create-community-dialog | 2.0 kB | 1.0 kB |

### /workspaces/[tenantId]/courses: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/data-table | 10.1 kB | 3.0 kB |
| src/components/discover/listing-card | 7.4 kB | 2.4 kB |
| src/components/catalog/catalog-list | 6.1 kB | 2.2 kB |
| lucide-react | 5.8 kB | 4.4 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| src/components/catalog/catalog-cover | 4.0 kB | 1.5 kB |
| src/components/ui/tabs | 3.9 kB | 1.1 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/lib/catalog | 3.9 kB | 1.6 kB |
| src/lib/course-structure | 3.4 kB | 1.1 kB |
| src/lib/docs | 3.2 kB | 1.5 kB |
| @radix-ui/react-tabs | 2.4 kB | 1.1 kB |
| src/lib/catalog-landing | 2.3 kB | 1.1 kB |
| src/components/phone-nav/page-pills | 2.3 kB | 1.2 kB |
| @radix-ui/react-avatar | 2.2 kB | 1.1 kB |

### /workspaces/[tenantId]/social/planner: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/social/planner | 37.4 kB | 10.0 kB |
| date-fns | 25.2 kB | 11.5 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| src/components/social/phone | 12.7 kB | 4.7 kB |
| lucide-react | 10.3 kB | 7.5 kB |
| src/components/calendar/week-view | 8.1 kB | 3.0 kB |
| src/components/social/schedule-manager | 7.5 kB | 2.6 kB |
| src/components/social/option-rows | 5.8 kB | 2.0 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/lib/social/composer-state | 4.8 kB | 1.9 kB |
| src/components/social/platform-ring | 4.4 kB | 1.7 kB |
| @radix-ui/react-hover-card | 4.3 kB | 1.7 kB |
| src/components/events/month-calendar | 4.3 kB | 1.8 kB |
| @radix-ui/react-roving-focus | 4.1 kB | 1.8 kB |
| src/lib/social/auto-dm | 4.1 kB | 1.7 kB |

### /workspaces/[tenantId]/social/inbox: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/social/inbox | 61.3 kB | 14.8 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| src/components/ui/sidebar | 10.8 kB | 3.1 kB |
| lucide-react | 8.4 kB | 6.5 kB |
| @radix-ui/react-dialog | 5.2 kB | 1.9 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| @base-ui/react | 4.0 kB | 1.9 kB |
| src/lib/event-view | 3.7 kB | 1.3 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| src/components/ui/sheet | 3.4 kB | 1.1 kB |
| src/lib/social/inbox | 3.0 kB | 1.3 kB |
| src/components/ui/bubble | 2.9 kB | 0.9 kB |
| @radix-ui/react-toggle-group | 2.4 kB | 1.0 kB |
| @radix-ui/react-avatar | 2.2 kB | 1.1 kB |
| src/components/ui/avatar | 2.0 kB | 0.6 kB |

### /workspaces/[tenantId]/newsletter: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/i18n/messages-scope | 0.4 kB | 0.3 kB |
| next-intl | 0.2 kB | 0.1 kB |

### /workspaces/[tenantId]/calendar: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/office/calendar | 50.4 kB | 13.3 kB |
| date-fns | 25.0 kB | 11.4 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| src/components/calendar/week-view | 8.1 kB | 3.0 kB |
| lucide-react | 7.6 kB | 5.5 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/components/events/month-calendar | 4.3 kB | 1.8 kB |
| @radix-ui/react-roving-focus | 4.1 kB | 1.8 kB |
| src/components/office/provider-logo | 4.1 kB | 1.2 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| next | 3.8 kB | 2.4 kB |
| src/lib/event-view | 3.7 kB | 1.3 kB |
| src/components/ui/select | 3.6 kB | 1.3 kB |
| src/components/ui/sheet | 3.4 kB | 1.1 kB |

### /workspaces/[tenantId]/events: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| date-fns | 22.6 kB | 10.1 kB |
| src/components/calendar/week-view | 8.1 kB | 3.0 kB |
| src/components/events/events-board | 7.4 kB | 2.8 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/components/events/month-calendar | 4.3 kB | 1.8 kB |
| src/lib/event-view | 3.7 kB | 1.3 kB |
| lucide-react | 3.6 kB | 2.5 kB |
| src/components/events/events-phone-menu | 2.5 kB | 1.0 kB |
| src/components/events/event-card | 2.5 kB | 1.1 kB |
| src/components/ui/button | 1.9 kB | 0.8 kB |
| src/components/ui/empty | 1.5 kB | 0.6 kB |
| src/components/cards-empty-state | 1.4 kB | 0.7 kB |
| src/components/ui/badge | 1.3 kB | 0.6 kB |
| src/components/discover/discover-chips | 1.2 kB | 0.6 kB |

### /workspaces/[tenantId]/settings: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| src/components/ministry-settings-form | 5.2 kB | 2.3 kB |
| @radix-ui/react-dialog | 5.2 kB | 1.9 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| @radix-ui/react-roving-focus | 4.1 kB | 1.8 kB |
| src/components/ui/alert-dialog | 3.1 kB | 0.9 kB |
| src/components/ui/dialog | 2.7 kB | 1.0 kB |
| lucide-react | 2.5 kB | 1.9 kB |
| src/components/sticky-save-bar | 2.5 kB | 1.2 kB |
| src/components/ui/command | 2.0 kB | 0.7 kB |
| src/components/ui/button | 1.9 kB | 0.8 kB |
| @radix-ui/react-alert-dialog | 1.8 kB | 0.6 kB |
| src/components/confirm-dialog | 1.7 kB | 0.8 kB |
| src/components/ui/card | 1.5 kB | 0.5 kB |
| src/hooks/use-unsaved-changes-guard | 1.4 kB | 0.6 kB |

### /workspaces/[tenantId]/docs: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/docs/docs-screen | 25.3 kB | 7.5 kB |
| src/components/data-table | 10.1 kB | 3.0 kB |
| lucide-react | 8.6 kB | 6.5 kB |
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| @radix-ui/react-dialog | 5.2 kB | 1.9 kB |
| src/components/ui/dropdown-menu | 5.0 kB | 1.2 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/components/office/provider-logo | 4.1 kB | 1.2 kB |
| src/components/ui/tabs | 3.9 kB | 1.1 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| src/components/ui/sheet | 3.4 kB | 1.1 kB |
| @dnd-kit/utilities | 3.2 kB | 1.3 kB |
| src/components/ui/alert-dialog | 3.1 kB | 0.9 kB |

### /workspaces/[tenantId]/link-in-bio: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/link-in-bio/bio-editor | 50.5 kB | 12.4 kB |
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/link-in-bio/bio-view | 23.8 kB | 6.9 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| lucide-react | 18.4 kB | 13.5 kB |
| embla-carousel-react | 17.4 kB | 7.0 kB |
| src/components/editor/editor-shell | 11.1 kB | 3.4 kB |
| src/components/giving/giving-logos | 10.5 kB | 5.1 kB |
| src/lib/crm-forms | 8.8 kB | 3.3 kB |
| src/lib/link-in-bio | 8.2 kB | 3.0 kB |
| src/components/discover/listing-card | 7.4 kB | 2.4 kB |
| src/lib/ads/ads | 7.3 kB | 2.6 kB |
| src/components/events/event-cover-picker | 7.2 kB | 2.3 kB |
| src/components/forms/form-fields | 6.6 kB | 2.3 kB |
| @dnd-kit/sortable | 6.4 kB | 2.7 kB |

## Largest lazy chunks (loaded on demand, not in any first load)

| Chunk | br | raw |
|---|---|---|
| static/chunks/df554124.48743e902e713804.js | 295.1 kB | 1161.9 kB |
| static/chunks/9b0008ae.8ed1ff3b892c90dc.js | 108.8 kB | 436.6 kB |
| static/chunks/89855.020a7c0ae9890f29.js | 84.1 kB | 344.6 kB |
| static/chunks/framework-b6305f3cbbcf949d.js | 57.1 kB | 213.8 kB |
| static/chunks/main-413d568910705b21.js | 33.9 kB | 134.8 kB |
| static/chunks/89654.c980606e81536137.js | 15.1 kB | 61.4 kB |
| static/chunks/42894.c962b277afbcebcc.js | 12.9 kB | 46.7 kB |
| static/chunks/70323.1ad2cb237e81963f.js | 8.1 kB | 25.2 kB |
| static/chunks/22981.d85bb4ee9e62a8f4.js | 6.3 kB | 21.4 kB |
| static/chunks/59656.27890d766a452cd2.js | 6.1 kB | 20.9 kB |
| static/chunks/5911.e1385086b0978603.js | 5.6 kB | 16.5 kB |
| static/chunks/19538.a580e3727294f102.js | 5.5 kB | 19.7 kB |
| static/chunks/9268.cc8d54746aa9f190.js | 5.2 kB | 17.7 kB |
| static/chunks/75075.40f2f0bb99bc7877.js | 5.0 kB | 12.9 kB |
| static/chunks/28409.3972ca2778489e4e.js | 4.4 kB | 12.2 kB |
