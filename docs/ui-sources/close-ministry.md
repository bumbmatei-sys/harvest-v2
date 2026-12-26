# Closing a ministry (U10-10 screens)

Drawings approved by the founder on 25 December 2026: `docs/design/reference/close-ministry`. No new kit items.

| Screen | Shared parts |
| --- | --- |
| Danger zone rows | `SettingsList` (list-block2, approved 2026-12-05), `AppTile` |
| What stops and what is kept (`settings=data/close`) | `SettingsList`, `AppTile`, `Button` |
| Sign in again, type the name, keep | `PhoneSheet`, `Field`, `Input`, `Button` |
| Closing ministry (owner and member) | `Card`, `Progress`, `Button`, `HarvestLogo` |
| Welcome back | `Dialog`, `Card`, `Item`, `AppTile`, `PlatformLogo`, `Button` |
| Five drawings | shared illustration parts (`art/shared.tsx`, `--pic-*` tokens): `ministryClosing`, `ministryLock`, `ministryOpen`, `ministryWaiting`, `ministryYours` |

Differences from the drawings:

- "What happens" has one more card, "Does not come back if you keep it", as the orchestrator asked: accounts, scheduled sends, scheduled articles and events.
- Computer: all steps to the confirmation are inside the Settings window.
