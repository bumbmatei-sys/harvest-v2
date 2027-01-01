# Public identity: one per ministry, one per person

Contract for the PB2 Public work. Founder decisions: #1165 comments 8233758666 and 8233783652. No code or migration comes with this document.

## Ministry

| Fact | Source |
| --- | --- |
| Name, about, logo, cover, social links | Public fields of the ministry profile (`ministry_profile_fields`) |
| Address (`/@handle`) | `public_addresses`, already one namespace |

- A surface reads the source. It stores only its override; nothing is copied. Empty means "follow the profile".
- An override is shown as one, and has "Reset to profile".
- A surface never writes back to the profile.
- Visibility, consent, publishing and approval stay separate per surface. Publishing one publishes no other. A field that is not public in the profile is not shown.

### When a change to the profile appears

As link in bio behaves today, and proposed for every surface: at once, for name, logo, cover, about and social links, wherever there is no override. An override changes only when its page is published again. Records of something that happened (a receipt, a sent email) keep what they showed.

## Where this stands in code (main at the time of writing)

- **Link in bio** already does this. `ministryIdentity` in `src/server/link-in-bio.ts` returns the profile's values, the page's overrides and which is which; the public page takes `page value || profile value` (`lookupPublicBio`). Logo and cover: the page's own `photo_file_id` / `cover_file_id` is the override, otherwise `ministry_bio_facts` serves the profile's picture.
- `bio_pages.profile_logo_id` / `profile_cover_id` (0256) are left over: since 0286 the public page no longer reads them. Dropping them is a later clean-up, not needed for PB2.
- **Blog** takes the profile's name, or the ministry's internal name when the profile has none (`blog_public_ministry`). It has no override.
- **A ministry with no public profile:** link in bio shows `@handle` as its name and no picture; the blog shows the internal name.
- `workspaces.name` is the internal name. **What the code does today:** renaming writes the new name over an existing profile name, also one that differs (`updateWorkspaceName` in `src/server/workspaces.ts`). **Wanted:** one's own choice stays, so the profile name follows only while the two were the same before the rename. The fix is its own change (#1292); merge that before relying on this line.

## Still to check before PB2 code

Directory listing, Discover host name, newsletter sender and header, website, emails, receipts and share pictures: which source each reads today, and whether it caches or snapshots it. Each one that keeps its own copy needs a plan that loses no words a person typed.

## Person

- One personal minister record per account (`minister_profiles` is keyed by the account; one public address per account).
- The account photo is the source; the minister record chooses whether to show it. Its display name is its own, set by the person. It stays hidden until the person says otherwise.
- A community member profile belongs to one community and is not an identity.
- A person's identity and a ministry's are never merged or copied into each other. Affiliation needs consent.
