# R5-6 Churches

Layout source: `docs/design/reference/navigation/missing-screens-reference.html` (Personal → Churches). Stacked on R5-5 Prayer (#671) because both add a Drizzle snapshot and the chain must stay linear.

## Delivered
- `/account/churches`: the verified church directory as a list (name, city and region, first service time), chips All and Following, a name or city search, a detail sheet (locations, service times, tradition, description, https website) and Follow church / Unfollow. The page answers 404 wherever the directory listing is closed (`churchDirectoryListingEnabled`, closed in production until the founder decides the open-listing rules).
- **Migration 0265 `church_follows`**: user-owned (`user_id`, `tenant_id` referencing the directory entry, `created_at`), row-level security by user, cascade on user or directory-entry delete. The app role can read and delete its own rows but **cannot insert**: a follow goes through `church_follow(uuid)`, a security-definer function that checks the church is opted in and verified (and puts the caller's own verified id back after the definer resets). The account export (`churchFollows`) and delete functions are patched.
- `/api/account/churches` GET (up to four directory pages of 50, with the person's follows marked) and POST (`{ tenantId, follow }`). Role-matrix cases and launch-gate rows added (806 methods, 711 in the matrix).

## Not drawn, by design
- **Distance** and the **Language** chip: the directory has no coordinates, no user location and no language field. Plan a visit and Save bookmark belong to other screens.

## Evidence
e2e `r5-churches` (390 px, axe light and dark, 44px: list, detail, following; follow, reload, search, unfollow). Integration: `church-follows` (only a listed and verified church can be followed; each person has their own follows; direct insert refused; unlisting hides the church), `your-data-coverage`, `your-data-export`, `your-data-delete`, `launch-gate-roles`, `launch-gate-roles-account`; unit `migrations`.
