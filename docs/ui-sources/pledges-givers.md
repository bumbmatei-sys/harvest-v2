# Pledges, givers and gift totals (missing screens `pledges`, `givers`, `money`)

No new kit code. Composed from `BuilderHeader`, `PhoneSheet`, `ChipRow`, shared `Card`, `Progress`, `InitialsCircle`, `DropdownMenu`, `InputGroup`, `RecordPicker`, `DatePicker`, `NativeSelect`, `QuickGift`, `EmptyState`. The computer's gifts list is one card of rows, as drawn; the ledger's table is unchanged.

Differences from the drawings: a pledge can be accepted or cancelled, its amount cannot be changed (the database fixes it); givers have no ••• menu; the computer's gifts have a sort button (by gift date, last added) and a "Givers" link, and each row keeps its •••; Fundraising has a "Pledges" link.

Cents are written only when there are any; files and receipts keep them. A giver who gave in two currencies is one row with both amounts, one under the other; they are never added. "The ministry's own currency" is the one with the most recorded gifts, as there is no currency setting yet.
