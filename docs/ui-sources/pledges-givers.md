# Pledges, givers and gift totals (missing screens `pledges`, `givers`, `money`)

No new kit code. Composed from `BuilderHeader`, `PhoneSheet`, `ChipRow`, shared `Card`, `Progress`, `InitialsCircle`, `RecordPicker`, `DatePicker`, `NativeSelect`, `EmptyState`; the gifts page keeps its shared `DataTable`.

Differences from the drawings: a pledge can be accepted or cancelled, its amount cannot be changed (the database fixes it); amounts show cents; givers have no ••• menu; the computer's gifts list keeps the shared table (with a new Method column) and its "Recent" chip.

A giver who gave in two currencies is one row with both amounts, one under the other; they are never added.
