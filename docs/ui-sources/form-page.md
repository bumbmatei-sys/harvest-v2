# Visitor form page (`/f/<slug>`)

**Approved drawings, 23 December 2026** (`docs/design/reference/form-page`). No new kit item.

- `src/components/forms/visitor-frame.tsx`: the calm cover with a round sheet (phone) or one white card (computer).
- `form-art.tsx`: the two pictures, taken from the drawings' `draw.cjs`; their own colours are `FORM_ART` in `theme-registry.ts`.
- `hosted-form.tsx`: loading, the form (the existing `PublicForm` in the shared form look, #906), thank you, and one "not open" screen for every reason. Newsletter forms use the same screens.
- `lib/form-sender.ts`: the page's short-lived proof is renewed without touching what was typed; the newsletter embed sends through it too.
