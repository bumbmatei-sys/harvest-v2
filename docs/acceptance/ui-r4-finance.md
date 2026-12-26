# UI rework R4: Finance (phone, unified menu)

Layout source: `docs/design/reference/navigation/nav-reference.html` (`finance()`).

## Delivered
- A balance panel under the search: "Available balance · {currency}" with the net amount (cents kept), Income and Expenses as whole amounts and the Finance tile. The figures are the list's own totals under the same filters, one currency at a time (the ••• sheet still switches the currency); nothing is added across currencies.
- Chips: All, Income, Expenses (unchanged). The round filter button is gone from the header: Filters is a row of the ••• sheet, with Export and the currency choice.
- One "Transactions" list: a rose giving tile for money in, a green finance tile for money out, the entry with its campaign or note and the day, the signed amount, Voided under a voided expense. The day headings and the chevron were removed. A row still opens the entry full screen.
- The count line is for screen readers only on the unified phone.

## Evidence
e2e `giving-ledger` (390 px, axe light and dark, 44px targets, header order, the balance panel's figures, currency choice, filters through •••, rows opening the entry, add and void). `manual-giving` unchanged and passing.

## Not delivered
The earlier phone's Income/Expenses trend cards stay on the earlier menu; the unified phone has no trend lines. Desktop is unchanged.
