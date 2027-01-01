# Client JavaScript per route (2026-12-31, commit defddf1862ae)

First load = every JS file the page's client components can need (upper bound; lazy chunks excluded). Page only = what the page adds on top of
the chunks every ministry page shares (for /workspaces pages) or the root chunks (others): on an in-app section change, roughly what is
downloaded and parsed new if not already cached. Brotli is what Cloudflare sends.

Root (framework + app bootstrap, every page): 109.8 kB brotli, 443.7 kB raw.
Ministry shell (shared by all 137 /workspaces/[tenantId] pages, root included): 469.5 kB brotli, 1841.6 kB raw.

## Heaviest first loads

| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |
|---|---|---|---|---|---|
| `/workspaces/[tenantId]/blog/[postId]` | 908.9 kB | 1070.2 kB | 3417.6 kB | 439.3 kB | 1576.0 kB |
| `/workspaces/[tenantId]/products/new/[kind]` | 877.5 kB | 1034.0 kB | 3333.4 kB | 408.0 kB | 1491.9 kB |
| `/workspaces/[tenantId]/products/[itemId]` | 876.3 kB | 1032.7 kB | 3330.6 kB | 406.8 kB | 1489.1 kB |
| `/workspaces/[tenantId]/docs/[docId]` | 856.8 kB | 1010.3 kB | 3269.1 kB | 387.3 kB | 1427.5 kB |
| `/workspaces/[tenantId]/discover/communities/[slug]/[[...path]]` | 781.7 kB | 920.2 kB | 2950.8 kB | 312.1 kB | 1109.2 kB |
| `/workspaces/[tenantId]/communities/joined/[slug]/[[...path]]` | 773.9 kB | 911.4 kB | 2924.2 kB | 304.3 kB | 1082.6 kB |
| `/account/notes/[id]` | 767.3 kB | 905.0 kB | 2897.5 kB | 657.5 kB | 2453.7 kB |
| `/workspaces/[tenantId]/newsletter/campaigns/[campaignId]` | 760.0 kB | 875.8 kB | 2882.0 kB | 290.4 kB | 1040.4 kB |
| `/workspaces/[tenantId]/link-in-bio/messages` | 695.5 kB | 803.3 kB | 2637.4 kB | 226.0 kB | 795.8 kB |
| `/workspaces/[tenantId]/link-in-bio` | 683.0 kB | 789.0 kB | 2594.8 kB | 213.4 kB | 753.2 kB |
| `/workspaces/[tenantId]/events/[eventId]/roster` | 664.0 kB | 765.0 kB | 2515.8 kB | 194.5 kB | 674.2 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/landing` | 659.9 kB | 762.0 kB | 2524.5 kB | 190.3 kB | 682.9 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/preview` | 644.5 kB | 744.0 kB | 2464.6 kB | 174.9 kB | 623.0 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/forms` | 643.7 kB | 743.1 kB | 2462.9 kB | 174.1 kB | 621.3 kB |
| `/workspaces/[tenantId]/crm/forms/[formId]/answers` | 643.5 kB | 741.8 kB | 2448.7 kB | 173.9 kB | 607.1 kB |
| `/workspaces/[tenantId]/crm/forms/[formId]/answers/[responseId]` | 643.5 kB | 741.8 kB | 2448.7 kB | 173.9 kB | 607.1 kB |
| `/courses/[slug]/learn` | 640.8 kB | 761.2 kB | 2448.2 kB | 531.0 kB | 2004.4 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/present` | 636.7 kB | 735.1 kB | 2438.3 kB | 167.1 kB | 596.7 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/connect` | 635.4 kB | 733.8 kB | 2435.5 kB | 165.9 kB | 593.9 kB |
| `/workspaces/[tenantId]/crm/people/[contactId]/statements/[year]` | 633.8 kB | 730.6 kB | 2420.5 kB | 164.3 kB | 578.9 kB |
| `/workspaces/[tenantId]/newsletter/automations/[automationId]` | 628.5 kB | 727.0 kB | 2410.3 kB | 158.9 kB | 568.8 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/boards` | 627.7 kB | 725.0 kB | 2414.8 kB | 158.2 kB | 573.3 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]/budget` | 626.6 kB | 724.0 kB | 2413.5 kB | 157.0 kB | 571.9 kB |
| `/workspaces/[tenantId]/social/compose` | 620.9 kB | 718.7 kB | 2374.4 kB | 151.3 kB | 532.8 kB |
| `/workspaces/[tenantId]/crm/people/[contactId]` | 616.2 kB | 710.6 kB | 2362.0 kB | 146.6 kB | 520.4 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]` | 611.6 kB | 707.0 kB | 2362.3 kB | 142.1 kB | 520.7 kB |
| `/workspaces/[tenantId]/crm/forms/[formId]` | 606.1 kB | 699.5 kB | 2317.8 kB | 136.5 kB | 476.2 kB |
| `/workspaces/[tenantId]/newsletter/forms/[formId]` | 606.1 kB | 699.5 kB | 2311.8 kB | 136.5 kB | 470.2 kB |
| `/workspaces/[tenantId]/social/ads/leads/forms/[formId]` | 598.6 kB | 691.2 kB | 2297.5 kB | 129.0 kB | 455.9 kB |
| `/workspaces/[tenantId]/social/ads/new` | 597.3 kB | 691.7 kB | 2303.3 kB | 127.7 kB | 461.7 kB |

## Main screens

| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |
|---|---|---|---|---|---|
| `/workspaces/[tenantId]/home` | 504.2 kB | 584.4 kB | 1958.4 kB | 34.6 kB | 116.8 kB |
| `/workspaces/[tenantId]/crm/people` | 516.5 kB | 598.4 kB | 2010.2 kB | 47.0 kB | 168.6 kB |
| `/workspaces/[tenantId]/crm/pipelines` | 523.5 kB | 605.5 kB | 2017.6 kB | 54.0 kB | 176.1 kB |
| `/workspaces/[tenantId]/campaigns` | 498.6 kB | 578.2 kB | 1948.4 kB | 29.0 kB | 106.9 kB |
| `/workspaces/[tenantId]/campaigns/new` | 536.9 kB | 621.1 kB | 2071.9 kB | 67.3 kB | 230.3 kB |
| `/workspaces/[tenantId]/campaigns/drafts/[draftId]` | 590.1 kB | 683.1 kB | 2278.1 kB | 120.5 kB | 436.5 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]` | 611.6 kB | 707.0 kB | 2362.3 kB | 142.1 kB | 520.7 kB |
| `/workspaces/[tenantId]/communities` | 536.1 kB | 619.4 kB | 2067.5 kB | 66.6 kB | 225.9 kB |
| `/workspaces/[tenantId]/courses` | 515.3 kB | 597.1 kB | 1997.7 kB | 45.8 kB | 156.2 kB |
| `/workspaces/[tenantId]/social/planner` | 576.8 kB | 668.2 kB | 2223.7 kB | 107.3 kB | 382.1 kB |
| `/workspaces/[tenantId]/social/inbox` | 540.3 kB | 627.2 kB | 2101.7 kB | 70.7 kB | 260.1 kB |
| `/workspaces/[tenantId]/newsletter` | 470.4 kB | 546.2 kB | 1843.1 kB | 0.8 kB | 1.5 kB |
| `/workspaces/[tenantId]/calendar` | 541.2 kB | 630.8 kB | 2120.4 kB | 71.7 kB | 278.8 kB |
| `/workspaces/[tenantId]/events` | 510.2 kB | 590.8 kB | 1981.4 kB | 40.7 kB | 139.8 kB |
| `/workspaces/[tenantId]/settings` | 496.0 kB | 574.8 kB | 1926.0 kB | 26.4 kB | 84.5 kB |
| `/workspaces/[tenantId]/docs` | 535.9 kB | 619.8 kB | 2073.5 kB | 66.4 kB | 231.9 kB |
| `/workspaces/[tenantId]/link-in-bio` | 683.0 kB | 789.0 kB | 2594.8 kB | 213.4 kB | 753.2 kB |

## What the ministry shell carries (parsed, minified)

| Package or folder | Parsed | gzip |
|---|---|---|
| next | 463.2 kB | 181.0 kB |
| src/lib/theme-registry | 108.6 kB | 19.0 kB |
| zod | 96.6 kB | 29.2 kB |
| src/components/illustration/illustrations | 96.4 kB | 11.0 kB |
| src/components/app-shell | 80.2 kB | 22.5 kB |
| lucide-react | 54.5 kB | 37.9 kB |
| @hugeicons/core-free-icons | 49.9 kB | 21.1 kB |
| use-intl | 39.3 kB | 12.6 kB |
| sonner | 33.7 kB | 9.2 kB |
| src/lib/navigation | 32.9 kB | 8.1 kB |
| better-auth | 30.7 kB | 11.4 kB |
| src/components/phone-nav/create-menu | 29.8 kB | 8.9 kB |
| src/components/phone-nav/app-dock | 27.5 kB | 8.3 kB |
| tailwind-merge | 26.6 kB | 8.2 kB |
| qrcode | 21.7 kB | 11.4 kB |
| src/i18n/errors | 20.9 kB | 7.3 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| @radix-ui/react-select | 19.1 kB | 6.6 kB |
| @floating-ui/dom | 18.0 kB | 7.1 kB |
| @radix-ui/react-dropdown-menu | 17.9 kB | 5.3 kB |
| src/components/phone-nav/phone-header | 12.3 kB | 3.7 kB |
| src/components/ui/sidebar | 11.7 kB | 3.3 kB |
| cmdk | 11.4 kB | 4.3 kB |
| react-remove-scroll | 10.5 kB | 4.0 kB |
| input-otp | 9.5 kB | 3.8 kB |

### /workspaces/[tenantId]/home: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/home/ministry-home-body | 9.3 kB | 3.4 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| lucide-react | 5.6 kB | 4.0 kB |
| src/components/ui/sheet | 5.0 kB | 1.9 kB |
| src/lib/phone-apps | 4.7 kB | 1.8 kB |
| src/components/home/home-notifications | 4.3 kB | 1.9 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/home/first-steps-card | 4.1 kB | 1.6 kB |
| next | 3.9 kB | 2.5 kB |
| src/components/home/home-focus | 3.6 kB | 1.3 kB |
| @radix-ui/react-switch | 3.5 kB | 1.5 kB |
| src/components/ui/alert-dialog | 3.3 kB | 1.0 kB |
| src/components/phone-nav/phone-sheet | 3.1 kB | 1.2 kB |
| src/components/ui/switch | 2.9 kB | 1.3 kB |
| src/lib/back-layers | 2.6 kB | 1.1 kB |

### /workspaces/[tenantId]/crm/people: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/crm/list-toolbar | 31.6 kB | 8.9 kB |
| src/components/crm/record-grid | 12.0 kB | 4.2 kB |
| src/components/crm/view-menu | 9.6 kB | 3.2 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/components/ui/glass-selection | 6.4 kB | 2.5 kB |
| src/lib/crm-fields | 5.5 kB | 2.1 kB |
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| lucide-react | 5.2 kB | 3.9 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/components/quick-create/quick-form | 3.6 kB | 1.7 kB |
| src/components/ui/dialog | 3.5 kB | 1.5 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| src/components/ui/alert-dialog | 3.3 kB | 1.0 kB |

### /workspaces/[tenantId]/crm/pipelines: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/crm/deals | 15.2 kB | 6.4 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/components/board/kanban-board | 6.4 kB | 2.7 kB |
| @dnd-kit/sortable | 6.4 kB | 2.7 kB |
| src/components/ui/glass-selection | 6.4 kB | 2.5 kB |
| src/components/ui/sheet | 5.0 kB | 1.9 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/components/ui/dialog | 3.5 kB | 1.5 kB |
| src/components/crm/record-picker | 3.4 kB | 1.5 kB |
| src/components/ui/alert-dialog | 3.3 kB | 1.0 kB |
| @dnd-kit/utilities | 3.2 kB | 1.3 kB |

### /workspaces/[tenantId]/campaigns: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/campaigns/type-picture | 19.5 kB | 3.7 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/components/ui/glass-selection | 6.4 kB | 2.5 kB |
| src/components/campaigns/campaign-phone-list | 5.7 kB | 2.2 kB |
| src/components/ui/sheet | 5.0 kB | 1.9 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/ui/alert-dialog | 3.3 kB | 1.0 kB |
| lucide-react | 3.1 kB | 2.3 kB |
| src/components/phone-nav/phone-sheet | 3.1 kB | 1.2 kB |
| src/components/discover/discover-chips | 3.0 kB | 1.4 kB |
| src/components/phone-nav/phone-more-sheet | 2.8 kB | 1.2 kB |
| src/components/side-pane/side-pane-context | 2.6 kB | 1.3 kB |
| src/lib/back-layers | 2.6 kB | 1.1 kB |
| src/lib/phone-icons | 2.5 kB | 1.3 kB |
| @radix-ui/react-toggle-group | 2.4 kB | 1.0 kB |

### /workspaces/[tenantId]/campaigns/new: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/campaigns/type-picture | 19.5 kB | 3.7 kB |
| src/components/builder/builder-phone | 16.6 kB | 4.8 kB |
| src/components/ui/sheet | 10.0 kB | 3.9 kB |
| input-otp | 9.5 kB | 3.8 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| @dnd-kit/sortable | 6.4 kB | 2.7 kB |
| src/components/ui/glass-selection | 6.4 kB | 2.5 kB |
| src/components/phone-nav/phone-sheet | 6.1 kB | 2.5 kB |
| src/components/sign-in-again | 5.9 kB | 2.5 kB |
| lucide-react | 5.8 kB | 4.2 kB |
| src/components/campaigns/campaign-phone-list | 5.7 kB | 2.2 kB |
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| src/lib/phone-icons | 5.1 kB | 2.5 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |

### /workspaces/[tenantId]/campaigns/drafts/[draftId]: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/campaigns/campaign-wizard | 41.8 kB | 12.4 kB |
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/campaigns/type-picture | 39.1 kB | 7.5 kB |
| lucide-react | 23.7 kB | 16.6 kB |
| src/components/builder/builder-phone | 16.6 kB | 4.8 kB |
| src/components/ui/dropdown-menu | 16.1 kB | 4.8 kB |
| src/lib/campaign-wizard | 14.2 kB | 4.3 kB |
| src/lib/campaign-wizard-form | 10.5 kB | 4.2 kB |
| src/components/ui/sheet | 10.0 kB | 3.9 kB |
| input-otp | 9.5 kB | 3.8 kB |
| src/components/events/event-cover-picker | 7.5 kB | 2.4 kB |
| src/components/ui/alert-dialog | 6.6 kB | 2.0 kB |
| @dnd-kit/sortable | 6.4 kB | 2.7 kB |
| src/components/ui/glass-selection | 6.4 kB | 2.5 kB |
| src/components/phone-nav/phone-sheet | 6.1 kB | 2.5 kB |

### /workspaces/[tenantId]/campaigns/[campaignId]: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/campaigns/type-picture | 39.1 kB | 7.5 kB |
| lucide-react | 21.2 kB | 15.0 kB |
| src/components/campaigns/campaign-boards | 16.6 kB | 5.1 kB |
| src/components/builder/builder-phone | 16.6 kB | 4.8 kB |
| src/components/ui/dropdown-menu | 16.1 kB | 4.8 kB |
| src/components/campaigns/project-options | 14.7 kB | 4.3 kB |
| src/components/campaigns/project-team | 14.2 kB | 4.4 kB |
| src/components/campaigns/campaign-budget | 11.3 kB | 3.6 kB |
| src/components/data-table | 10.3 kB | 3.1 kB |
| src/components/ui/sheet | 10.0 kB | 3.9 kB |
| src/components/campaigns/campaign-report | 9.8 kB | 3.5 kB |
| input-otp | 9.5 kB | 3.8 kB |
| src/components/ui/sheet-swipe | 8.2 kB | 3.5 kB |
| src/lib/campaign-wizard | 7.1 kB | 2.1 kB |

### /workspaces/[tenantId]/communities: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/builder/builder-phone | 16.6 kB | 4.8 kB |
| src/components/communities/communities-table | 11.6 kB | 3.4 kB |
| src/components/data-table | 10.3 kB | 3.1 kB |
| input-otp | 9.5 kB | 3.8 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| @dnd-kit/sortable | 6.4 kB | 2.7 kB |
| src/components/phone-nav/tool-rows | 6.3 kB | 2.1 kB |
| src/components/sign-in-again | 5.9 kB | 2.5 kB |
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| lucide-react | 5.2 kB | 3.8 kB |
| src/lib/phone-apps | 4.7 kB | 1.8 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |

### /workspaces/[tenantId]/courses: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/data-table | 10.3 kB | 3.1 kB |
| lucide-react | 9.0 kB | 6.6 kB |
| src/components/catalog/catalog-list | 8.5 kB | 3.1 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/components/discover/listing-card | 7.4 kB | 2.4 kB |
| src/components/phone-nav/tool-rows | 6.3 kB | 2.1 kB |
| src/components/ui/sheet | 5.0 kB | 1.9 kB |
| src/lib/phone-apps | 4.7 kB | 1.8 kB |
| src/lib/catalog | 4.4 kB | 1.8 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/lib/course-structure | 3.4 kB | 1.1 kB |
| src/components/ui/alert-dialog | 3.3 kB | 1.0 kB |
| src/components/phone-nav/phone-sheet | 3.1 kB | 1.2 kB |
| src/components/discover/discover-chips | 3.0 kB | 1.4 kB |

### /workspaces/[tenantId]/social/planner: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/social/planner | 62.0 kB | 16.7 kB |
| react-day-picker | 46.0 kB | 14.2 kB |
| date-fns | 25.4 kB | 11.7 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| src/components/social/phone | 13.3 kB | 5.0 kB |
| lucide-react | 11.0 kB | 7.9 kB |
| src/components/calendar/week-view | 8.4 kB | 3.2 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/lib/social/composer-state | 7.6 kB | 2.9 kB |
| src/components/social/schedule-manager | 7.6 kB | 2.6 kB |
| src/components/phone-nav/tool-rows | 6.3 kB | 2.1 kB |
| src/components/social/option-rows | 5.8 kB | 2.0 kB |
| src/components/ui/calendar | 5.5 kB | 1.9 kB |
| src/components/ui/sheet | 5.0 kB | 1.9 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |

### /workspaces/[tenantId]/social/inbox: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/social/inbox | 87.1 kB | 21.7 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| src/components/ui/sidebar | 11.7 kB | 3.3 kB |
| lucide-react | 10.3 kB | 7.8 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/components/ui/glass-selection | 6.4 kB | 2.5 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/lib/event-view | 4.5 kB | 1.6 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| @base-ui/react | 4.0 kB | 1.9 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/lib/social/inbox | 3.7 kB | 1.5 kB |
| src/components/quick-create/quick-form | 3.6 kB | 1.7 kB |
| src/components/ui/dialog | 3.5 kB | 1.5 kB |

### /workspaces/[tenantId]/newsletter: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/i18n/messages-scope | 0.4 kB | 0.3 kB |
| next-intl | 0.3 kB | 0.3 kB |

### /workspaces/[tenantId]/calendar: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/office/calendar | 64.1 kB | 16.7 kB |
| date-fns | 25.5 kB | 11.8 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| lucide-react | 9.9 kB | 7.0 kB |
| src/components/calendar/week-view | 8.4 kB | 3.2 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/components/home/home-calendar-phone | 5.2 kB | 2.3 kB |
| src/components/ui/sheet | 5.0 kB | 1.9 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/lib/phone-apps | 4.7 kB | 1.8 kB |
| src/lib/event-view | 4.5 kB | 1.6 kB |
| src/components/events/month-calendar | 4.3 kB | 1.9 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/office/provider-logo | 4.0 kB | 1.2 kB |
| src/components/ui/field | 3.9 kB | 1.3 kB |

### /workspaces/[tenantId]/events: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| date-fns | 22.6 kB | 10.1 kB |
| src/components/events/events-board | 12.3 kB | 4.1 kB |
| src/components/calendar/week-view | 8.4 kB | 3.2 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/components/ui/sheet | 5.0 kB | 1.9 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| lucide-react | 4.5 kB | 3.3 kB |
| src/lib/event-view | 4.5 kB | 1.6 kB |
| src/components/events/month-calendar | 4.3 kB | 1.9 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |
| src/components/ui/alert-dialog | 3.3 kB | 1.0 kB |
| src/components/events/event-card | 3.1 kB | 1.3 kB |
| src/components/phone-nav/phone-sheet | 3.1 kB | 1.2 kB |
| src/components/discover/discover-chips | 3.0 kB | 1.4 kB |

### /workspaces/[tenantId]/settings: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| input-otp | 9.5 kB | 3.8 kB |
| src/components/ministry-settings-form | 5.9 kB | 2.6 kB |
| src/components/sign-in-again | 5.9 kB | 2.5 kB |
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| @radix-ui/react-roving-focus | 4.1 kB | 1.8 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/ui/dialog | 3.5 kB | 1.5 kB |
| src/components/ui/alert-dialog | 3.3 kB | 1.0 kB |
| src/components/sticky-save-bar | 2.9 kB | 1.3 kB |
| src/lib/back-layers | 2.6 kB | 1.1 kB |
| lucide-react | 2.4 kB | 1.7 kB |
| src/hooks/use-unsaved-changes-guard | 2.2 kB | 0.9 kB |
| src/components/confirm-dialog | 2.1 kB | 1.0 kB |
| src/components/ui/command | 2.1 kB | 0.8 kB |

### /workspaces/[tenantId]/docs: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| src/components/docs/docs-screen | 31.5 kB | 9.2 kB |
| src/components/data-table | 10.3 kB | 3.1 kB |
| lucide-react | 9.0 kB | 6.7 kB |
| src/components/ui/dropdown-menu | 8.1 kB | 2.4 kB |
| src/components/phone-nav/tool-rows | 6.3 kB | 2.1 kB |
| @radix-ui/react-radio-group | 5.4 kB | 2.1 kB |
| src/components/ui/sheet | 5.0 kB | 1.9 kB |
| @radix-ui/react-popover | 5.0 kB | 1.9 kB |
| src/lib/phone-apps | 4.7 kB | 1.8 kB |
| src/components/ui/sheet-swipe | 4.1 kB | 1.7 kB |
| src/components/office/provider-logo | 4.0 kB | 1.2 kB |
| @radix-ui/react-checkbox | 3.9 kB | 1.6 kB |
| src/components/ui/dialog | 3.5 kB | 1.5 kB |
| src/components/ui/input-group | 3.4 kB | 1.2 kB |

### /workspaces/[tenantId]/link-in-bio: page-only contents

| Package or folder | Parsed | gzip |
|---|---|---|
| src/components/link-in-bio/bio-editor | 105.6 kB | 27.3 kB |
| react-day-picker | 46.0 kB | 14.2 kB |
| src/components/link-in-bio/bio-view | 44.6 kB | 13.1 kB |
| @dnd-kit/core | 39.1 kB | 12.8 kB |
| lucide-react | 26.5 kB | 19.3 kB |
| date-fns | 21.3 kB | 9.0 kB |
| src/components/files/file-viewer | 20.8 kB | 6.6 kB |
| src/components/social/platform-logo | 19.1 kB | 8.3 kB |
| embla-carousel-react | 17.4 kB | 7.0 kB |
| src/components/builder/builder-phone | 16.6 kB | 4.8 kB |
| src/components/link-in-bio/blocks | 15.3 kB | 7.4 kB |
| src/lib/link-in-bio | 13.6 kB | 4.5 kB |
| src/components/giving/giving-logos | 11.2 kB | 5.4 kB |
| src/lib/crm-forms | 10.2 kB | 3.5 kB |
| src/content/legal/documents | 10.1 kB | 3.9 kB |

## Largest lazy chunks (loaded on demand, not in any first load)

| Chunk | br | raw |
|---|---|---|
| static/chunks/df554124.bfebc0c8f36ddf8e.js | 295.1 kB | 1161.9 kB |
| static/chunks/05f6971a.c90f0e1768496c27.js | 216.7 kB | 1010.8 kB |
| static/chunks/9b0008ae.20e02cf28b250e00.js | 108.9 kB | 436.6 kB |
| static/chunks/89855.d1aac54d348b53aa.js | 84.1 kB | 344.6 kB |
| static/chunks/41833.8ede5c54015b2cee.js | 63.3 kB | 269.8 kB |
| static/chunks/framework-b6305f3cbbcf949d.js | 57.1 kB | 213.8 kB |
| static/chunks/main-3b0084a21a435191.js | 36.2 kB | 143.6 kB |
| static/chunks/46753e05.7ae5b225a2ddbd4d.js | 36.6 kB | 148.1 kB |
| static/chunks/73765.5bd8641ab8b265b8.js | 7.7 kB | 22.4 kB |
| static/chunks/82069-dfed924e4dde735b.js | 6.7 kB | 21.9 kB |
| static/chunks/28409.c171d4fa5de19ddc.js | 6.8 kB | 19.5 kB |
| static/chunks/71824.532f66c1f7d396ed.js | 6.5 kB | 18.5 kB |
| static/chunks/22981.d85bb4ee9e62a8f4.js | 6.3 kB | 21.4 kB |
| static/chunks/59656.27890d766a452cd2.js | 6.1 kB | 20.9 kB |
| static/chunks/24202.c38048a88a92cfd8.js | 6.0 kB | 23.4 kB |
