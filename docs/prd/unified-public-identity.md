# Harvest V2 — Unified public identity and public presence

**Status:** Founder-endorsed product direction for review; design only, not implementation, migration, publishing or activation authorization.
**Date:** 15 December 2026
**Scope:** Public profiles, ministry page, link-in-bio, church and ministers directories, website builder, storefront, giving and public landing pages; management on mobile and desktop.
**Companions:** [Ministry mobile #586](https://github.com/bumbmatei-sys/harvest-v2/pull/586), [Ministry desktop #587](https://github.com/bumbmatei-sys/harvest-v2/pull/587), [Personal app and directories #588](https://github.com/bumbmatei-sys/harvest-v2/pull/588), [Pricing #589](https://github.com/bumbmatei-sys/harvest-v2/pull/589), [Onboarding #590](https://github.com/bumbmatei-sys/harvest-v2/pull/590).
**North star:** One identity. One source of information. Multiple ways to present it.

## 1. Context and constraints

Existing [public-mode / Discover PRD](public-mode-social-discover-navigation.md), [community PRD](harvest-communities.md), [founder decisions](../decisions/founder-decisions-2026-11.md) and [launch contract](professional-v1-launch-scope.md) already describe ministry page, link-in-bio, articles, website builder, public catalog, giving links and editor conventions. Unify their public identity, presentation and publication infrastructure; do not merge unrelated domain records or rebuild approved existing pages without a migration review. Inspect actual current schemas, routes, PR #568 and any newer changes, approved components and public-page capabilities before implementation. This PRD is a product direction, not a claim that every surface is deployed.

- Preserve approved Studio Admin/shadcn shared editor layout, themes, mobile-first screens, existing focused editor/wizard contracts, kit provenance and permission-aware shell. Existing founder decisions: editor steps in sidebar, right live preview from 1280px, pane and preview not both open below 1600px, draft autosave, publish checklist, view-as visitor/member, click-to-field where supported; preserve or reconcile with #586/#587.
- Existing link-in-bio design approved: location block shows address/Open in maps, not embedded map; the global church directory map is a distinct discovery surface (#588), not a mandate to embed maps on public profiles.
- Do not change payment decisions: Dodo for Harvest SaaS only, creator-commerce/donation providers separately undecided, external ministry giving methods until approved; all paid features and live activation subject to existing LLC/provider gates (#589). No automatic publication of existing private content.
- Public pages are not a second CMS for all internal data. Domain engines remain the source of truth for courses, events, funds, communities, articles and other resources.
- Proposed URL patterns, free basic link-in-bio, shared block scope and detailed technical safeguards need implementation review; do not interpret as approval of new domains, paid services or public listing activation.

## 2. PUB-01 — Shared public identity, separate ownership

One reusable public identity model and profile component system for eligible church, ministry, missionary, evangelist, nonprofit, Christian creator and individual minister identities. Shared fields: stable public ID, handle/slug, display name, approved logo/photo/cover, short bio, longer about/mission, public contact preferences, verified public links/social accounts, public language/region, public branding settings, permitted linked resources. Use typed optional extensions by identity type; no separate duplicate public-profile infrastructure for each type.

Ownership:
- A ministry workspace owns its organization public identity. Editors and publishers authorized by workspace permissions; owners control identity and custom domain. Public profile is a curated projection, not a dump of workspace settings/CRM.
- A personal identity is owned by the individual account. Personal minister profile is opt-in and separate from any ministry they belong to. People may own several workspaces and have an independent public profile. Existing personal account does not automatically imply a public profile. Never use private email, auth name/photo, exact location, private notes, beliefs, conversion history or other membership data without explicit approved publication.
- Associations (minister serves at church, leader, creator affiliated with ministry) require explicit authorized links and consent where appropriate. Removing affiliation never deletes an independently owned profile or grants the ministry ownership of it. One person may have many authorized affiliations; directory claim alone is not tenant access.
- Church profile and multi-campus public venues link to canonical church listing/venue records (#588); no parallel address or service time databases. Minister availability, skills, credentials, coarse service region and church-only/public audience reuse #588 profile services; never make restricted minister data public through website or search.
- A standalone community, course, product, event, article or campaign keeps its own canonical public identity/slug, owner and domain access policy. It can reference the parent's public branding and profile; it is not itself a duplicate organization profile.

Changes to shared fields propagate to every authorized published surface that inherits them, after explicit review/publish for identity changes (draft edits never become live prematurely). Support intentional per-page display override (e.g. short tagline, cover image, campaign headline), clearly labeled as override with reset-to-inherited. Distinguish shared identity fields from presentation settings. Avoid stale cached public identity: publish version and invalidate dependent pages/indexes. No automatic copy of private logo/description or disclosure of restricted fields.

## 3. PUB-02 — Three public presentations

| Presentation | Purpose | Structure |
|---|---|---|
| Link in bio | Compact social-media landing page | Mobile-first stack of profile header, links, actions and eligible content blocks |
| Standard public profile | Consistent Harvest identity and Discover landing | Header, About, Communities, Courses, Events, Articles, Giving, optional type-specific sections; only enabled/eligible tabs |
| Website | Custom multi-page external presence | Branded navigation, pages, sections, layout and custom domain on eligible plan; dynamic blocks and domain content |

Same identity and linked canonical records, distinct layouts and purposes. Do not force a full website. Standard profile remains available inside Harvest even if external custom website exists; public website may be separate route or external verified link, without losing profile/listing. Giving page and storefront are specialized public views/landing-page templates referencing canonical domain resources. Community landing page and course curriculum retain specialized domain requirements, membership and checkout behavior. Dynamic blocks render only approved resources the visitor may see, independent of parent profile visibility.

Suggested identity presets:
| Type | Suggested optional public sections |
|---|---|
| Church | Public meeting venues, service times with timezone, leadership (consented), communities, giving, gatherings |
| Missionary | Mission fields at safe regional granularity, public projects, partnership links, updates |
| Evangelist | Calling, public outreach events, ministry availability via opt-in minister profile, resources |
| Christian creator | About, courses, products, community, articles |
| Ministry/nonprofit | Mission, published projects, approved giving methods/fundraisers, published impact reports |
| Individual minister | Bio, roles/skills, service region, languages, availability, consented references/portfolio, service inquiries per #588 |

Presets are optional starting layouts. Add/remove/reorder applicable sections; required legal/accessibility/safety elements cannot be disabled. Never expose a private home congregation or minister home address. Do not confuse verified identity/location with theological endorsement.

## 4. PUB-03 — One reusable block-based page infrastructure

Reuse the existing editor foundation and approved components. Shared page schema: stable page ID, owner, presentation mode, template, ordered blocks, typed block props/reference IDs, draft/published version, locale, design tokens and visibility. Builder modes may expose a restricted subset of blocks/options. Link-in-bio compact stack, standard profile curated sections, website responsive multi-page layouts, public landing pages focused templates. Preserve existing domain-specific editors for course curriculum, fundraising setup, registration form, community admission and product configuration; they use shared public renderer rather than becoming arbitrary webpage editors.

| Block | Canonical source / behavior |
|---|---|
| Profile header | Shared approved public identity, inheritance/explicit overrides |
| Rich text | Page-owned sanitized content |
| Social links / external buttons | Approved public identity links or page-specific safe URLs |
| Gallery / images / video | Authorized published media, accessibility metadata, approved embeds |
| Giving | Publicly enabled ways-to-give and eligible fundraiser references; external payment methods until approved |
| Communities | Published eligible community listings/landing pages; membership gates |
| Courses | Published course catalog, actual access/price state |
| Events | Public events/registration; dates/timezone/cancellation/capacity from canonical event |
| Products | Published eligible digital products/offers; commerce feature gates |
| Articles | Published article records |
| Location | Authorized public venue/address and Open in maps; no private location |
| Contact form / Message me | Existing hosted form/contact flow and permission-aware inbox, consent/spam protection |
| Newsletter signup | Canonical audience consent and signup form; never auto-subscribe visitor |
| Optional hero/CTA/navigation/section | Presentation-only configuration, accessible templates |

Add/remove/reorder with keyboard and touch alternatives; configure block, preview, duplicate where useful, save draft, publish checklist, publish/unpublish and restore previous version (proposed recovery). Stable block IDs and versioned schema; reuse rather than clone canonical records. Dynamic references resolve current authorized publication state at render, do not persist stale private content in page versions. If referenced record delisted/unpublished/deleted, remove or truthful unavailable state, invalidate caches; never leak content through older page snapshot. Explicit manual curation vs automatically include eligible items (opt-in), with preview. No executable user JS or arbitrary raw HTML; sanitize rich content and URLs, allowlist safe embed origins, CSP, file scanning, accessible media/alt text, prevent XSS, link spoofing, unsafe redirects and SSRF. Existing approved provider/integration gates preserved.

## 5. PUB-04 — Public presence management in unified ministry app

Publish → Pages becomes public presence workspace:
- Public identity: shared public info, brand, preview, type preset and publishing controls.
- Link in bio: compact landing layout, link management and dynamic content blocks.
- Website: page tree/navigation, responsive page builder, domain settings (eligible tiers).
- Storefront: public presentation of eligible catalog; product/course domain settings remain Manage → Products.
- Giving page: public display of approved giving methods and campaigns; donor records/finance remain Manage → Finance.
- Public landing pages: contextual event, outreach/campaign and resource page links/configuration, not duplicate editors or records.

Communities remain Connect → Communities; events/projects use canonical shared systems. Pages controls public presentation only, with contextual Edit public page shortcuts from canonical records; user returns to originating context. Personal public/minister profile edited from personal profile settings and explicit directory flow, never a compulsory ministry workspace. Discover listing management reachable from Pages/public identity and relevant resource editor, same underlying status; avoid a second public profile admin. Shared permission-aware routing; no additional bottom nav destination.

Desktop retains approved shared editor sidebar/preview, optional contextual panels with existing breakpoint constraints; phone uses focused editing steps, compact preview toggle, no conflicting global bars. Responsive preview shows real renderer with synthetic/authorized preview context and clear draft watermark, not fake public publication. Accessible drag alternatives, focus restore, autosave status/error and preview links not publicly shareable by default.

## 6. PUB-05 — URLs, domains, routing and stable public links

Illustrative patterns only (confirm current canonical route and domain before choosing, no DNS changes):
- theharvestos.com/hope → standard public profile
- theharvestos.com/hope/links → compact link-in-bio
- theharvestos.com/hope/events, /courses, /give, /articles → relevant public views
- hopeministries.org → eligible custom website (example only, not ownership or availability claim)

Use stable public identity/resource IDs independent of editable slug. Audit reserved paths and existing routes; prefer namespaced routes if root collision risk. Unique normalized handles, reserved names, impersonation protection, safe Unicode normalization, conflict resolution. Slug rename should show impact, preserve old authorized public links through reviewed redirects/aliases where safe, prevent old handle takeover and redirect loops; do not keep redirect to private/deleted/suspended content. Stable QR links must not break on ordinary layout/branding change. Legacy link-in-bio/ministry/event/course URLs mapped and tested; canonical URLs, sitemap and metadata avoid SEO duplication and only expose eligible content. A custom domain does not replace the identity in Discover or grant public access to private content.

Custom domain eligibility per approved tier. Verify DNS ownership before activation; TLS provisioning/renewal, host allowlist/tenant mapping, abuse/impersonation review, safe disconnect and reassignment with re-verification, fallback Harvest URL, prevention of dangling-domain takeover and cross-tenant cookies. Show pending/verified/error states and clear DNS steps. No arbitrary proxying of domains or provider chosen/activated by PRD. Preview and actual publication domain mapping must be reviewed separately. Use authorized locale/translation, canonical/hreflang where appropriate. Public site accessibility, SEO and social preview metadata use only explicit public fields; private/unlisted pages excluded from index/sitemap according to controls.

## 7. PUB-06 — Publication, listing and visitor permissions

Separate states:
- Draft: authorized editors only; preview authenticated or scoped expiring token where approved; no index.
- Unlisted: intentionally published public link, not Harvest Discover and request no external index; explain link is not private or access control and noindex is not a security guarantee.
- Public: public page available, not automatically Discover-listed.
- Discover opt-in and eligibility/review: distinct from publication; pending/approved/rejected/suspended, based on existing directory policy and #588. Only eligible listed public projections in global search, directory pins, recommendations and public caches. Ministers may have restricted eligible church-only visibility; never publish restricted profile via public profile renderer.
- Unpublish/revoke/delete: immediately deny public source access, invalidate caches/search/index/sitemap and shared blocks, retain authorized draft/audit under retention policy. No promise of instant removal of third-party copies/caches; avoid exposing sensitive data in first place.

Separate editor (draft) and publisher/owner permissions where supported; least privilege, preview vs publish authorization, explicit publish checklist with changed shared fields/dependent surfaces, no accidental auto-publish or bulk visibility expansion. Version/audit actor/time, diff/rollback without bypassing current permissions or listing approval. Concurrent edits conflict resolution, draft autosave, invalid link/blocked source state. Public listing verification identity/address scope only, not endorsement. Profile claim/moderation/report/block, correction, suspension and appeal as specified #588. Do not auto-associate public identity with a personal account or workspace simply because names match.

Privacy: public page only sanitized approved metadata. Private CRM, donations/donor lists, financial balances, internal reports/tasks/events, private community content, unpublished courses, personal journals and messaging not accessible. Public event registrant and course learner info not exposed by block. Contact inquiry requires appropriate notice and consent, spam/rate-limit, permission-aware delivery, no hidden tracking/marketing subscription, no actual sending until provider gate. For guest contact, clarify message goes to ministry. Directory lookup distinct from existing pastoral referral workflow. Personal and organization domains never share private credentials/session data. Security review of preview, cache key/tenant/visitor audience, CDN invalidation, access revocation, cross-tenant references, safe public file URLs and content moderation.

## 8. PUB-07 — Shared branding and analytics

Public brand tokens (logo, imagery, color, typography, typography/accessibility fallback, public button/link styles) shared across presentations, separate from user's private UI theme. Optional per-presentation overrides and responsive preview, reset to shared brand. Ensure sufficient contrast, focus, reduced motion and legibility; do not ship user-controlled arbitrary CSS/JS by default. Existing Harvest app theme remains unchanged. Media reused through canonical asset service, ownership/license/alt text, no duplicate upload just to show same image.

One privacy-aware public analytics event contract with identity/page/presentation/resource/CTA IDs and permitted aggregate metrics: views, clicks, referrer category (sanitized), conversions such as successful consented join/enroll/register/inquiry where permitted. Distinguish page view from ministry impact; no fabricated numbers or inflated counts. Shared reporting in Publish → Analytics/Pages contextual view, same events aggregated rather than multiple tracking scripts. Free basic vs paid detailed analytics per pricing review; no paywall for privacy/security/export rights. Consent and jurisdiction-specific legal review, no sensitive religious profiling, precise location, pastoral response, private reading data, cross-site identity stitching or advertising targeting. Minimize logs, retention and IP handling; separate creator's page analytics from tenant-private personal information. No analytics provider activated here.

## 9. PUB-08 — Pricing and growth

Align #589. Proposed clarification: free ministry basic link-in-bio using standard shared profile and limited block customization, plus basic public profile and eligible church/minister listing. Starter+ full customization, multi-page website, custom domain and detailed analytics according to plan/readiness. Exact free block/page allowance and paid site/page/domain count to validate with unit economics and founder review; no additional product tiers. Basic directory listings free; paid plan does not affect verification or preferential placement. Personal minister profile free and independently owned. Website builder paid gate remains; Free compact links/profile editor is restricted mode, not unrestricted website builder. On downgrade, preserve authored drafts/data and authorized export, keep basic eligible profile/links and fallback Harvest URL; explain treatment of custom domain/paid pages with notice and review, no surprise deletion or billing. Do not publish previously private content on fallback.

Growth loop: ministry creates free public profile → shares Harvest link → visitors discover eligible communities/courses/events → optionally create free personal account → participate/serve → other ministries discover Harvest. Respect direct links and contextual onboarding #590; no forced signup for public viewing, no artificial share/recruit incentives or spam, no hidden tracking or mandatory marketing subscription. Branding attribution is a proposed transparent choice to review, not mandatory paid removal rule. Harvest can become a ministry's digital presence while allowing external websites/exports and no lock-in.

## 10. Architecture and migration

One public identity registry/projection, shared brand/media, page schema/editor/renderer, dynamic block registry, publication/versioning/visibility resolver, Discover index/read projection, domain/slug registry, public analytics contract. Reuse existing public routes, domain service and tenant RLS; proposed contract names illustrative. Domain resources stay canonical with their own permissions and feature gates. Resolve public data through explicit allowlisted DTOs, not admin API or raw joins bypassing RLS. Server-side checks for authoring/publishing, per-block access, listing, entitlement, custom host. Cache only safe public data keyed by identity, published version, locale and relevant audience; authenticated/restricted previews separate no-store, revoked content never served from stale cache. Performance: SSR/cached approved public projections, responsive assets, lazy media, bounded dynamic block queries, no admin JS bundles or user scripts, accessible failure/empty states.

Inventory existing ministry-page, link-in-bio, church profile, public catalog, giving and website records; map shared fields and overrides, identify owner-approved canonical values; conflicting values require review, do not choose silently. Preserve links, content order, theme/branding and access. Backfill draft identity and associations safely; no auto-publication, no destructive migration, dual-read/redirect and rollback plan where needed. Existing independent tenant/user ownership must not be collapsed. Coordinate #588 directory claims/referrals and #586/#587 navigation; #589 plan gate and #590 public profile setup. Build shared infrastructure once in phased slices, not parallel rewrites. No migration or activation in this PR.

## 11. Delivery and acceptance

1. Audit actual routes, public schemas, existing page/preview components, link-in-bio and founder-approved designs; resolve overlaps with open PRs, especially #568 and #586–590. Confirm canonical URL patterns and free/paid block allowances.
2. Shared identity + public projection/brand and safe migration of existing link-in-bio/ministry profile, standard profile and compact links, publication/access gates.
3. Reusable block registry/renderer and contextual management for existing eligible domain pages, then full website builder and custom domain as separately approved.
4. Directory integration, dynamic invalidation, public analytics, privacy and SEO review, pilots and performance; legal/provider readiness and independent review before enable.

Acceptance:
- Edit shared identity once and see same authorized published fields across profile/links/website/giving/storefront; intentional override retained/reset, draft not live. Personal profile survives leaving a workspace, affiliation consent and independent ownership enforced.
- Three presentations work on mobile/desktop with existing approved editor; add/remove/reorder/configure typed blocks, preview real rendering, draft/error recovery, publish review and restore; dynamic courses/events/giving show real allowed records and update/unpublish without duplication. No private resources even through draft preview, cache or old version.
- Type presets configurable, same underlying model, no new hidden app forks. Publish → Pages reachable with canonical domain shortcuts, permissions/entitlements and readiness enforced; free profile/basic links vs paid website/custom domain consistent with approved pricing.
- Stable links/QR/legacy routes, collision/slug change, unlisted/noindex, sitemap/index invalidation, unknown/blocked host, domain verification/disconnect/reclaim and no cross-tenant leakage tested. No external domain changes until explicit approval.
- Discover opt-in/review distinct; church-only minister profile never publicly exposed; public preview/claims and reports safe. Contact/newsletter actions require consent, spam protection, no unapproved sends or payment.
- Responsive 360/390/398/430px and 1280/1440/1920px, keyboard/screen reader/reduced motion, contrast and media fallback, public page performance measured, light/dark editor screenshots with approved kit provenance. Unit for schema/inheritance/routes/publication and renderer, integration/RLS for permissions/visibility/cache revocation, E2E for all presentation modes and downgrade/migration. No live payment or real data in fixtures. Independent review, exact-head green CI and separate deployment/activation approval remain mandatory.

## 12. Design references

[Interactive TypeScript reference and preview instructions](../design/unified-public-identity/README.md): three public presentations of same identity, shared identity editing, block builder, profile presets, public management, visibility/Discover, ownership and growth loop. Local synthetic state only, no live publication, DNS, domain registration, analytics, payments, contact sending or production change.
