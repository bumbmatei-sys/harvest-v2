# Social inbox: notes, labels, saved replies

Drawings: `docs/design/reference/missing-screens/computer.html`, `note` and `labels` (approved 24 Dec 2026). No new kit item: the shared
`ResponsivePanel`, `DropdownMenu`, `Checkbox`, `Input`, `Textarea`, `Button` and `Skeleton`. The server already had all three.

- The round "+" beside the reply box opens: Saved reply, Note for your team, Labels.
- Notes sit under the messages, only for the team; a person can change or delete their own.
- Labels show above the messages; the Labels window ticks them and makes new ones. A label has no stored colour: its place in the list picks a dot.
- Saved replies are not drawn. They use the same window and rows: choose one to put it in the reply box (with any `{{word}}` filled first), or write,
  change and remove them. Shown only to people with `social:saved_replies`. Choosing one sends nothing.
- Labels are also under the thread's More menu on a phone. The computer's toolbar is one row of named icons.
- A label change refused because a teammate changed the conversation is read again and made once more. Renaming and removing a label is not built yet.
