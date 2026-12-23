# U04 rest

## Saved verses on phones (22 Dec 2026)

No new kit item. `/account/bible/saved` takes the personal tools' header: the shared `ToolScreen` search band and chips over the existing list-block28 rows; desktop is unchanged.

### Personal Home groups and Activity (22 Dec 2026)

No new kit item. Layout source: the personal Home in `docs/design/reference/navigation/nav-reference.html`. My communities, Upcoming events and Recently saved are the existing `HomeLine` rows with `HomeTile`; Activity keeps `PhoneItemList`.

### Area 4 match: People and Inbox on phones (22 Dec 2026)

No new kit item. Layout source: `docs/design/reference/navigation/nav-reference.html` (`peoplePage`, `person()`, `inbox()`). `src/components/crm/person-phone-actions.tsx` (new) is the person page's Schedule follow-up and Record gift rows: shadcn `ItemGroup`, `Item`, `ItemMedia`, `ItemContent`, `ItemTitle`, `ItemDescription` over the existing quick-create forms (`QuickTask`, `QuickGift`). People rows keep the existing star button (founder decision) and lose the chevron. Inbox rows stay the shared `ChatListRow`, now with a one-line preview and the reference's time column (time, Yesterday, weekday, date).

## Staff review of reading plans

No new kit items. `src/components/bible/staff-plan-review.tsx` composes the parts of the Discover staff review (DataTable, side panel on shadcn Sheet, ConfirmDialog, Field, EmptyState) in the shared StaffPageFrame.

## Saved shows the Bible

No new kit items: verse rows use the Saved screen rows and chips; desktop uses `SettingsList` link rows.
