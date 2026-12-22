# U04 rest

## From f2677be11e86b3f37df8abe4b059826bacbaa799


### Match: personal tools, Saved, Prayer, Churches (22 Dec 2026)

No new kit item. Layout source: `docs/design/reference/navigation/missing-screens-reference.html` (Personal tool screens). `src/components/personal/tool-screen.tsx` is composed from existing parts only: shadcn `InputGroup`, `Collapsible` and `Button`, with the shared `PhoneListHead`, `PhoneMoreSheet` and `AppTile`. `src/components/account/saved-phone.tsx` adds `ChipRow`, shadcn `Card` (the Continue lesson card, a token gradient, no artwork), `EmptyState`, `Alert` and `PhoneSheet`. `prayer-screen.tsx` and `churches-screen.tsx` use the same tool-screen parts; the Churches "Plan a visit" form is shadcn `Field` and `Input` over the existing reminders route. Desktop Saved keeps its earlier layout.

Review changes (22 Dec): the founder mockup landscape moved from the onboarding scenes to `src/components/brand/landscape.tsx` (also used by the Continue lesson card); `ToolGroup` now wraps the Home's `HomeGroup`; the Answered tag is `StatusBadge`; Plan a visit is its own sheet (shadcn `Field`, `Input`, `Button`).

## Saved verses on phones (22 Dec 2026)

No new kit item. `/account/bible/saved` takes the personal tools' header: the shared `ToolScreen` search band and chips over the existing list-block28 rows; desktop is unchanged.
