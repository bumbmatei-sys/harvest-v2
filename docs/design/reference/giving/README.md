# Ways to give (approved 24 Dec 2026)

The founder approved these drawings on 24 Dec 2026. They replace the older Ways to give screens and the Give block on the public page.
Open `give.html?s=<screen>&theme=light|dark` with sample data only.

| Screen | `s` |
| --- | --- |
| Empty list, list, computer list | `empty`, `list`, `d-list` |
| Add, a pasted link, Zelle | `add`, `link`, `zelle` |
| Give block in the page editor | `block` |
| Public page: list, tiles, computer | `page`, `tiles`, `d-page` |
| Zelle and bank details on the public page | `pay`, `bank`, `d-page&win=1` |

Decisions:
- A pasted link is recognized by its host. The approved host list stays; there is no free "any link" kind.
- The amount step on `/@handle/give` goes away until a payment provider is connected.
- Harvest never handles the money: links open the service, Zelle and bank transfer show details to copy.
- Ways to give can be added from inside the page editor, without leaving it.
- The Report link stays on the page. The feature stays off in production until it is opened there.
- A block that cannot be used yet is greyed out without a sentence, and block tiles are only as high as the icon and the name.
