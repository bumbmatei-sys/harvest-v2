# Client JavaScript per route (2026-12-13, commit 1d274a4192a3)

First load = every JS file the page's client components can need (upper bound; lazy chunks excluded). Page only = what the page adds on top of
the chunks every ministry page shares (for /workspaces pages) or the root chunks (others): on an in-app section change, roughly what is
downloaded and parsed new if not already cached. Brotli is what Cloudflare sends.

Root (framework + app bootstrap, every page): 108.5 kB brotli, 439.9 kB raw.
Ministry shell (shared by all 115 /workspaces/[tenantId] pages, root included): 519.7 kB brotli, 2042.3 kB raw.

## Heaviest first loads

| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |
|---|---|---|---|---|---|
| `/workspaces/[tenantId]/docs/[docId]` | 842.9 kB | 1006.9 kB | 3265.5 kB | 323.1 kB | 1223.3 kB |
| `/workspaces/[tenantId]/discover/communities/[slug]/[[...path]]` | 840.5 kB | 1003.1 kB | 3238.7 kB | 320.8 kB | 1196.5 kB |
| `/workspaces/[tenantId]/newsletter/automations/[automationId]` | 820.9 kB | 963.6 kB | 3158.9 kB | 301.1 kB | 1116.7 kB |
| `/workspaces/[tenantId]/communities/joined/[slug]/[[...path]]` | 820.8 kB | 980.9 kB | 3166.2 kB | 301.0 kB | 1123.9 kB |
| `/workspaces/[tenantId]/blog/[postId]` | 818.6 kB | 978.4 kB | 3133.5 kB | 298.8 kB | 1091.2 kB |
| `/workspaces/[tenantId]/products/new/[kind]` | 781.6 kB | 913.4 kB | 2996.7 kB | 261.8 kB | 954.4 kB |
| `/workspaces/[tenantId]/products/[itemId]` | 780.4 kB | 912.2 kB | 2994.1 kB | 260.7 kB | 951.8 kB |
| `/workspaces/[tenantId]/newsletter/campaigns/[campaignId]` | 737.1 kB | 861.9 kB | 2820.9 kB | 217.4 kB | 778.6 kB |
| `/workspaces/[tenantId]/link-in-bio/messages` | 726.5 kB | 855.2 kB | 2826.9 kB | 206.8 kB | 784.7 kB |
| `/workspaces/[tenantId]/link-in-bio` | 720.8 kB | 848.8 kB | 2805.8 kB | 201.1 kB | 763.5 kB |
| `/workspaces/[tenantId]/social/ads/leads/forms/[formId]` | 717.9 kB | 844.3 kB | 2800.0 kB | 198.1 kB | 757.8 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/boards` | 704.8 kB | 829.6 kB | 2767.5 kB | 185.0 kB | 725.2 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/landing` | 695.7 kB | 819.6 kB | 2741.4 kB | 176.0 kB | 699.1 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/forms` | 689.9 kB | 813.1 kB | 2716.8 kB | 170.2 kB | 674.6 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/preview` | 686.7 kB | 809.5 kB | 2707.9 kB | 167.0 kB | 665.7 kB |
| `/workspaces/[tenantId]/giving/ledger` | 685.1 kB | 807.3 kB | 2690.5 kB | 165.3 kB | 648.2 kB |
| `/workspaces/[tenantId]/social/ads/new` | 683.5 kB | 807.0 kB | 2692.7 kB | 163.8 kB | 650.4 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/budget` | 683.3 kB | 805.6 kB | 2693.3 kB | 163.5 kB | 651.0 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/present` | 682.0 kB | 804.1 kB | 2688.0 kB | 162.2 kB | 645.7 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect` | 680.8 kB | 802.9 kB | 2685.4 kB | 161.1 kB | 643.1 kB |
| `/workspaces/[tenantId]/crm/pipelines` | 673.7 kB | 794.6 kB | 2655.7 kB | 154.0 kB | 613.4 kB |
| `/workspaces/[tenantId]/crm/pipelines/[pipelineId]` | 673.7 kB | 794.6 kB | 2655.7 kB | 154.0 kB | 613.4 kB |
| `/workspaces/[tenantId]/social/dashboard` | 673.3 kB | 794.2 kB | 2629.3 kB | 153.5 kB | 587.0 kB |
| `/workspaces/[tenantId]/social/ads/overview` | 671.5 kB | 792.3 kB | 2630.5 kB | 151.8 kB | 588.2 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]` | 669.7 kB | 790.4 kB | 2641.6 kB | 149.9 kB | 599.4 kB |
| `/workspaces/[tenantId]/social/ads/leads` | 665.4 kB | 785.6 kB | 2616.8 kB | 145.6 kB | 574.6 kB |
| `/workspaces/[tenantId]/home/activity` | 665.1 kB | 785.2 kB | 2614.6 kB | 145.3 kB | 572.4 kB |
| `/workspaces/[tenantId]/social/ads/rules` | 664.1 kB | 784.1 kB | 2615.8 kB | 144.4 kB | 573.5 kB |
| `/workspaces/[tenantId]/social/analytics` | 663.9 kB | 783.7 kB | 2598.3 kB | 144.1 kB | 556.1 kB |
| `/workspaces/[tenantId]/home` | 657.9 kB | 777.1 kB | 2594.7 kB | 138.1 kB | 552.4 kB |

## Main screens

| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |
|---|---|---|---|---|---|
| `/workspaces/[tenantId]/home` | 657.9 kB | 777.1 kB | 2594.7 kB | 138.1 kB | 552.4 kB |
| `/workspaces/[tenantId]/crm/people` | 574.1 kB | 675.5 kB | 2260.0 kB | 54.4 kB | 217.8 kB |
| `/workspaces/[tenantId]/crm/pipelines` | 673.7 kB | 794.6 kB | 2655.7 kB | 154.0 kB | 613.4 kB |
| `/workspaces/[tenantId]/campaigns` | 551.0 kB | 649.4 kB | 2168.2 kB | 31.2 kB | 126.0 kB |
| `/workspaces/[tenantId]/campaigns/new` | 556.4 kB | 655.4 kB | 2184.3 kB | 36.6 kB | 142.0 kB |
| `/workspaces/[tenantId]/campaigns/drafts/[draftId]` | 589.7 kB | 693.2 kB | 2310.4 kB | 69.9 kB | 268.1 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]` | 669.7 kB | 790.4 kB | 2641.6 kB | 149.9 kB | 599.4 kB |
| `/workspaces/[tenantId]/communities` | 535.7 kB | 631.8 kB | 2101.4 kB | 15.9 kB | 59.1 kB |
| `/workspaces/[tenantId]/courses` | 541.4 kB | 638.2 kB | 2113.2 kB | 21.7 kB | 71.0 kB |
| `/workspaces/[tenantId]/social/planner` | 577.2 kB | 678.5 kB | 2243.0 kB | 57.4 kB | 200.8 kB |
| `/workspaces/[tenantId]/social/inbox` | 562.1 kB | 662.6 kB | 2207.7 kB | 42.3 kB | 165.4 kB |
| `/workspaces/[tenantId]/newsletter` | 519.7 kB | 613.8 kB | 2042.3 kB | 0.0 kB | 0.0 kB |
| `/workspaces/[tenantId]/calendar` | 587.1 kB | 689.9 kB | 2286.7 kB | 67.4 kB | 244.4 kB |
| `/workspaces/[tenantId]/events` | 542.7 kB | 639.5 kB | 2125.3 kB | 23.0 kB | 83.1 kB |
| `/workspaces/[tenantId]/settings` | 533.3 kB | 628.9 kB | 2088.3 kB | 13.5 kB | 46.0 kB |
| `/workspaces/[tenantId]/docs` | 561.9 kB | 661.1 kB | 2193.6 kB | 42.1 kB | 151.4 kB |
| `/workspaces/[tenantId]/link-in-bio` | 720.8 kB | 848.8 kB | 2805.8 kB | 201.1 kB | 763.5 kB |

## What the ministry shell carries (parsed, minified)

| Package or folder | Parsed | gzip |
|---|---|---|
| next | 469.3 kB | 182.4 kB |
| src/i18n/messages | 434.9 kB | 126.4 kB |
| src/components/app-shell | 112.6 kB | 30.8 kB |
| zod | 96.5 kB | 29.1 kB |
| motion | 75.2 kB | 23.4 kB |
| src/lib/theme-registry | 73.8 kB | 12.0 kB |
| lucide-react | 50.5 kB | 34.9 kB |
| motion-dom | 48.2 kB | 25.0 kB |
| use-intl | 38.8 kB | 12.3 kB |
| react-hook-form | 38.5 kB | 13.2 kB |
| sonner | 33.7 kB | 9.2 kB |
| better-auth | 30.7 kB | 11.4 kB |
| tailwind-merge | 26.6 kB | 8.2 kB |
| src/lib/navigation | 26.3 kB | 6.7 kB |
| @radix-ui/react-select | 20.4 kB | 6.8 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| @floating-ui/dom | 18.0 kB | 7.1 kB |
| src/components/illustration/illustration | 16.1 kB | 4.0 kB |
| @radix-ui/react-menu | 13.7 kB | 4.5 kB |
| @radix-ui/react-scroll-area | 13.7 kB | 4.3 kB |
| cmdk | 11.5 kB | 4.3 kB |
| src/components/ui/sidebar | 10.8 kB | 3.1 kB |
| react-remove-scroll | 10.5 kB | 4.0 kB |
| src/components/data-table | 10.1 kB | 3.0 kB |
| @radix-ui/react-tooltip | 8.3 kB | 3.1 kB |

### /workspaces/[tenantId]/home: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| recharts | 282.6 kB | 113.3 kB |
| victory-vendor | 53.5 kB | 18.3 kB |
| d3-shape | 23.3 kB | 5.2 kB |
| @radix-ui/react-navigation-menu | 14.4 kB | 4.6 kB |
| decimal.js-light | 12.6 kB | 5.4 kB |
| @radix-ui/react-toast | 11.3 kB | 4.0 kB |
| @reduxjs/toolkit | 10.6 kB | 4.4 kB |
| @radix-ui/react-slider | 10.3 kB | 4.0 kB |
| immer | 8.9 kB | 3.6 kB |
| @radix-ui/react-one-time-password-field | 8.3 kB | 3.2 kB |
| @radix-ui/react-form | 7.8 kB | 2.8 kB |
| @radix-ui/react-menubar | 7.0 kB | 2.2 kB |
| es-toolkit | 6.1 kB | 4.0 kB |
| @radix-ui/react-context-menu | 5.8 kB | 1.8 kB |
| src/components/home/edit-home | 5.7 kB | 2.3 kB |

### /workspaces/[tenantId]/crm/people: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/crm/list-toolbar | 28.0 kB | 7.7 kB |
| @radix-ui/react-navigation-menu | 14.4 kB | 4.6 kB |
| @radix-ui/react-toast | 11.3 kB | 4.0 kB |
| src/components/crm/record-grid | 10.3 kB | 4.0 kB |
| @radix-ui/react-slider | 10.3 kB | 4.0 kB |
| @radix-ui/react-one-time-password-field | 8.3 kB | 3.2 kB |
| @radix-ui/react-form | 7.8 kB | 2.8 kB |
| src/components/crm/view-menu | 7.2 kB | 2.4 kB |
| lucide-react | 7.2 kB | 5.5 kB |
| @radix-ui/react-menubar | 7.0 kB | 2.2 kB |
| @radix-ui/react-context-menu | 5.8 kB | 1.8 kB |
| @radix-ui/react-radio-group | 5.7 kB | 2.2 kB |
| src/lib/crm-fields | 5.5 kB | 2.1 kB |
| src/components/ui/dropdown-menu | 5.1 kB | 1.2 kB |
| @radix-ui/react-password-toggle-field | 4.4 kB | 1.9 kB |

### /workspaces/[tenantId]/crm/pipelines: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| recharts | 256.9 kB | 103.6 kB |
| victory-vendor | 53.5 kB | 18.3 kB |
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| d3-shape | 23.3 kB | 5.2 kB |
| src/components/crm/deals | 18.8 kB | 7.1 kB |
| @radix-ui/react-navigation-menu | 14.4 kB | 4.6 kB |
| decimal.js-light | 12.6 kB | 5.4 kB |
| @radix-ui/react-toast | 11.3 kB | 4.0 kB |
| @reduxjs/toolkit | 10.6 kB | 4.4 kB |
| @radix-ui/react-slider | 10.3 kB | 4.0 kB |
| immer | 8.9 kB | 3.6 kB |
| @radix-ui/react-one-time-password-field | 8.3 kB | 3.2 kB |
| @radix-ui/react-form | 7.8 kB | 2.8 kB |
| @radix-ui/react-menubar | 7.0 kB | 2.2 kB |
| @dnd-kit/sortable | 6.4 kB | 2.7 kB |

### /workspaces/[tenantId]/campaigns: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @radix-ui/react-navigation-menu | 14.4 kB | 4.6 kB |
| @radix-ui/react-toast | 11.3 kB | 4.0 kB |
| @radix-ui/react-slider | 10.3 kB | 4.0 kB |
| @radix-ui/react-one-time-password-field | 8.3 kB | 3.2 kB |
| @radix-ui/react-form | 7.8 kB | 2.8 kB |
| @radix-ui/react-menubar | 7.0 kB | 2.2 kB |
| @radix-ui/react-context-menu | 5.8 kB | 1.8 kB |
| @radix-ui/react-radio-group | 5.7 kB | 2.2 kB |
| src/components/ui/dropdown-menu | 5.1 kB | 1.2 kB |
| @radix-ui/react-password-toggle-field | 4.4 kB | 1.9 kB |
| @radix-ui/react-checkbox | 4.1 kB | 1.7 kB |
| @radix-ui/react-accordion | 4.1 kB | 1.6 kB |
| src/components/campaigns/campaign-phone-list | 3.2 kB | 1.5 kB |
| @radix-ui/react-tabs | 2.5 kB | 1.2 kB |
| lucide-react | 2.5 kB | 1.9 kB |

### /workspaces/[tenantId]/campaigns/new: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @radix-ui/react-navigation-menu | 14.4 kB | 4.6 kB |
| @radix-ui/react-toast | 11.3 kB | 4.0 kB |
| @radix-ui/react-slider | 10.3 kB | 4.0 kB |
| @radix-ui/react-one-time-password-field | 8.3 kB | 3.2 kB |
| @radix-ui/react-form | 7.8 kB | 2.8 kB |
| @radix-ui/react-menubar | 7.0 kB | 2.2 kB |
| @radix-ui/react-context-menu | 5.8 kB | 1.8 kB |
| src/components/campaigns/campaign-type-art | 5.8 kB | 2.0 kB |
| @radix-ui/react-radio-group | 5.7 kB | 2.2 kB |
| src/components/ui/dropdown-menu | 5.1 kB | 1.2 kB |
| lucide-react | 5.0 kB | 3.2 kB |
| @radix-ui/react-password-toggle-field | 4.4 kB | 1.9 kB |
| @radix-ui/react-checkbox | 4.1 kB | 1.7 kB |
| @radix-ui/react-accordion | 4.1 kB | 1.6 kB |
| src/components/campaigns/campaign-phone-list | 3.2 kB | 1.5 kB |

### /workspaces/[tenantId]/campaigns/drafts/[draftId]: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/campaigns/campaign-wizard | 31.0 kB | 8.7 kB |
| @radix-ui/react-navigation-menu | 14.4 kB | 4.6 kB |
| lucide-react | 12.3 kB | 9.3 kB |
| @radix-ui/react-radio-group | 11.4 kB | 4.4 kB |
| @radix-ui/react-toast | 11.3 kB | 4.0 kB |
| src/components/editor/editor-shell | 11.1 kB | 3.4 kB |
| @radix-ui/react-slider | 10.3 kB | 4.0 kB |
| @radix-ui/react-one-time-password-field | 8.3 kB | 3.2 kB |
| @radix-ui/react-form | 7.8 kB | 2.8 kB |
| src/components/events/event-cover-picker | 7.2 kB | 2.3 kB |
| @radix-ui/react-menubar | 7.0 kB | 2.2 kB |
| @radix-ui/react-context-menu | 5.8 kB | 1.8 kB |
| src/components/campaigns/campaign-type-art | 5.8 kB | 2.0 kB |
| src/lib/campaign-wizard | 5.8 kB | 2.0 kB |
| src/components/ui/button | 5.6 kB | 2.4 kB |

### /workspaces/[tenantId]/campaigns/[campaignId]: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| recharts | 282.6 kB | 113.3 kB |
| victory-vendor | 53.5 kB | 18.3 kB |
| d3-shape | 23.3 kB | 5.2 kB |
| @radix-ui/react-navigation-menu | 14.4 kB | 4.6 kB |
| decimal.js-light | 12.6 kB | 5.4 kB |
| @radix-ui/react-toast | 11.3 kB | 4.0 kB |
| @reduxjs/toolkit | 10.6 kB | 4.4 kB |
| @radix-ui/react-slider | 10.3 kB | 4.0 kB |
| immer | 8.9 kB | 3.6 kB |
| @radix-ui/react-one-time-password-field | 8.3 kB | 3.2 kB |
| @radix-ui/react-form | 7.8 kB | 2.8 kB |
| @radix-ui/react-menubar | 7.0 kB | 2.2 kB |
| es-toolkit | 6.1 kB | 4.0 kB |
| @radix-ui/react-context-menu | 5.8 kB | 1.8 kB |
| @radix-ui/react-radio-group | 5.7 kB | 2.2 kB |

### /workspaces/[tenantId]/communities: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/communities/communities-table | 5.9 kB | 2.1 kB |
| @radix-ui/react-dialog | 5.4 kB | 2.0 kB |
| @radix-ui/react-checkbox | 4.1 kB | 1.7 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| lucide-react | 3.3 kB | 2.6 kB |
| src/components/ui/dialog | 2.7 kB | 1.0 kB |
| @radix-ui/react-tabs | 2.5 kB | 1.2 kB |
| src/components/ui/item | 2.3 kB | 0.9 kB |
| @radix-ui/react-avatar | 2.3 kB | 1.1 kB |
| src/components/phone-nav/page-pills | 2.3 kB | 1.2 kB |
| src/components/communities/create-community-dialog | 2.0 kB | 1.0 kB |
| src/components/ui/avatar | 2.0 kB | 0.6 kB |
| src/components/ui/button | 1.9 kB | 0.8 kB |
| src/components/ui/empty | 1.5 kB | 0.6 kB |

### /workspaces/[tenantId]/courses: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/discover/listing-card | 7.4 kB | 2.4 kB |
| lucide-react | 6.1 kB | 4.7 kB |
| src/components/catalog/catalog-list | 6.1 kB | 2.2 kB |
| @radix-ui/react-checkbox | 4.1 kB | 1.7 kB |
| src/components/catalog/catalog-cover | 4.0 kB | 1.5 kB |
| src/lib/catalog | 3.9 kB | 1.6 kB |
| src/lib/course-structure | 3.4 kB | 1.1 kB |
| src/lib/docs | 3.2 kB | 1.5 kB |
| @radix-ui/react-tabs | 2.5 kB | 1.2 kB |
| src/lib/catalog-landing | 2.3 kB | 1.1 kB |
| @radix-ui/react-avatar | 2.3 kB | 1.1 kB |
| src/components/phone-nav/page-pills | 2.3 kB | 1.2 kB |
| src/lib/lesson-video | 2.1 kB | 0.9 kB |
| src/components/ui/avatar | 2.0 kB | 0.6 kB |
| @radix-ui/react-progress | 1.9 kB | 0.9 kB |

### /workspaces/[tenantId]/social/planner: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/social/planner | 37.8 kB | 10.3 kB |
| date-fns | 25.2 kB | 11.5 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| src/components/social/phone | 12.7 kB | 4.7 kB |
| lucide-react | 10.0 kB | 7.4 kB |
| src/components/calendar/week-view | 8.1 kB | 3.0 kB |
| src/components/social/schedule-manager | 7.5 kB | 2.6 kB |
| @radix-ui/react-popover | 6.3 kB | 2.2 kB |
| src/components/social/option-rows | 5.8 kB | 2.0 kB |
| src/components/events/month-calendar | 4.3 kB | 1.9 kB |
| @radix-ui/react-checkbox | 4.1 kB | 1.7 kB |
| src/lib/social/auto-dm | 4.1 kB | 1.7 kB |
| src/lib/event-view | 3.7 kB | 1.3 kB |
| src/lib/social/auto-dm-ui | 3.6 kB | 1.6 kB |
| src/components/ui/sheet | 3.4 kB | 1.1 kB |

### /workspaces/[tenantId]/social/inbox: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/social/inbox | 61.3 kB | 14.8 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| src/components/ui/sidebar | 10.8 kB | 3.1 kB |
| lucide-react | 9.4 kB | 7.2 kB |
| @radix-ui/react-dialog | 5.4 kB | 2.0 kB |
| src/components/ui/dropdown-menu | 5.1 kB | 1.2 kB |
| @base-ui/react | 4.0 kB | 1.9 kB |
| src/lib/event-view | 3.7 kB | 1.3 kB |
| src/components/ui/sheet | 3.4 kB | 1.1 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| src/lib/social/inbox | 3.0 kB | 1.3 kB |
| src/components/ui/bubble | 2.9 kB | 0.9 kB |
| @radix-ui/react-toggle-group | 2.5 kB | 1.0 kB |
| @radix-ui/react-avatar | 2.3 kB | 1.1 kB |
| src/components/ui/avatar | 2.0 kB | 0.6 kB |

### /workspaces/[tenantId]/newsletter: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|

### /workspaces/[tenantId]/calendar: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/office/calendar | 50.3 kB | 13.2 kB |
| react-day-picker | 46.0 kB | 14.1 kB |
| date-fns | 25.4 kB | 11.7 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| lucide-react | 8.7 kB | 6.4 kB |
| src/components/calendar/week-view | 8.1 kB | 3.0 kB |
| @radix-ui/react-popover | 6.3 kB | 2.2 kB |
| src/components/ui/calendar | 5.6 kB | 1.9 kB |
| src/components/events/month-calendar | 4.3 kB | 1.9 kB |
| @radix-ui/react-checkbox | 4.1 kB | 1.7 kB |
| src/components/office/provider-logo | 4.1 kB | 1.2 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| @radix-ui/react-switch | 3.8 kB | 1.6 kB |
| src/components/ui/select | 3.7 kB | 1.3 kB |
| src/lib/event-view | 3.7 kB | 1.3 kB |

### /workspaces/[tenantId]/events: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| date-fns | 22.6 kB | 10.1 kB |
| src/components/calendar/week-view | 8.1 kB | 3.0 kB |
| src/components/events/events-board | 7.4 kB | 2.8 kB |
| @radix-ui/react-popover | 6.3 kB | 2.2 kB |
| src/components/ui/dropdown-menu | 5.1 kB | 1.2 kB |
| lucide-react | 4.7 kB | 3.4 kB |
| src/components/events/month-calendar | 4.3 kB | 1.9 kB |
| src/lib/event-view | 3.7 kB | 1.3 kB |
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
| @radix-ui/react-popover | 6.3 kB | 2.2 kB |
| @radix-ui/react-radio-group | 5.7 kB | 2.2 kB |
| src/components/ministry-settings-form | 5.3 kB | 2.3 kB |
| lucide-react | 3.2 kB | 2.3 kB |
| src/components/ui/alert-dialog | 3.2 kB | 0.9 kB |
| src/components/ui/dialog | 2.7 kB | 1.0 kB |
| src/components/sticky-save-bar | 2.5 kB | 1.2 kB |
| src/components/ui/command | 2.0 kB | 0.7 kB |
| src/components/ui/button | 1.9 kB | 0.8 kB |
| src/components/confirm-dialog | 1.7 kB | 0.8 kB |
| src/components/ui/card | 1.5 kB | 0.5 kB |
| src/hooks/use-unsaved-changes-guard | 1.4 kB | 0.6 kB |
| src/components/ui/alert | 1.2 kB | 0.6 kB |
| src/components/ui/popover | 1.0 kB | 0.4 kB |
| src/components/ui/radio-group | 0.9 kB | 0.5 kB |

### /workspaces/[tenantId]/docs: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/docs/docs-screen | 25.3 kB | 7.5 kB |
| lucide-react | 9.7 kB | 7.4 kB |
| @radix-ui/react-popover | 6.3 kB | 2.2 kB |
| @radix-ui/react-radio-group | 5.7 kB | 2.2 kB |
| @radix-ui/react-checkbox | 4.1 kB | 1.7 kB |
| src/components/office/provider-logo | 4.1 kB | 1.2 kB |
| src/components/ui/sheet | 3.4 kB | 1.1 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| @dnd-kit/utilities | 3.2 kB | 1.3 kB |
| src/components/ui/alert-dialog | 3.2 kB | 0.9 kB |
| src/components/ui/dialog | 2.7 kB | 1.0 kB |
| @radix-ui/react-tabs | 2.5 kB | 1.2 kB |
| @radix-ui/react-avatar | 2.3 kB | 1.1 kB |
| src/lib/files-screen | 2.3 kB | 1.1 kB |

### /workspaces/[tenantId]/link-in-bio: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| recharts | 256.9 kB | 103.6 kB |
| victory-vendor | 53.5 kB | 18.3 kB |
| src/components/link-in-bio/bio-editor | 50.5 kB | 12.4 kB |
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/link-in-bio/bio-view | 23.8 kB | 6.9 kB |
| d3-shape | 23.3 kB | 5.2 kB |
| lucide-react | 19.4 kB | 14.5 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| embla-carousel-react | 17.4 kB | 7.0 kB |
| decimal.js-light | 12.6 kB | 5.4 kB |
| src/components/editor/editor-shell | 11.1 kB | 3.4 kB |
| @reduxjs/toolkit | 10.6 kB | 4.4 kB |
| src/components/giving/giving-logos | 10.5 kB | 5.1 kB |
| immer | 8.9 kB | 3.6 kB |
| src/lib/crm-forms | 8.8 kB | 3.3 kB |

## Largest lazy chunks (loaded on demand, not in any first load)

| Chunk | br | raw |
|---|---|---|
| static/chunks/df554124.48743e902e713804.js | 295.1 kB | 1161.9 kB |
| static/chunks/9b0008ae.8ed1ff3b892c90dc.js | 108.8 kB | 436.6 kB |
| static/chunks/framework-b6305f3cbbcf949d.js | 57.1 kB | 213.8 kB |
| static/chunks/main-413d568910705b21.js | 33.9 kB | 134.8 kB |
| static/chunks/75075.40f2f0bb99bc7877.js | 5.0 kB | 12.9 kB |
| static/chunks/18042.b717bb20c7356430.js | 1.9 kB | 5.2 kB |
| static/chunks/app/api/account/community-appeals/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
| static/chunks/app/api/account/community-applications/[applicationId]/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
| static/chunks/app/api/account/community-calendar/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
| static/chunks/app/api/account/data/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
| static/chunks/app/api/account/delete/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
| static/chunks/app/api/account/donation-receipts/[receiptId]/manage/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
| static/chunks/app/api/account/donation-receipts/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
| static/chunks/app/api/account/learning/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
| static/chunks/app/api/account/onboarding/route-ddcca93d94cdee87.js | 1.2 kB | 3.7 kB |
