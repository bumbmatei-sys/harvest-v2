# Wave 4 — Founder Physical-Device Manual Acceptance Guide

> **Rule:** **Do NOT mark passed using only browser emulation.** Every checkbox below must be run on real physical hardware with synthetic test accounts and synthetic data only.
> **Status:** Not yet completed. Leave all boxes unchecked until physically verified by the founder.
> **Total time estimate:** **2–3 hours** (roughly 50–60 min S22 Ultra, 30–40 min Tab S9+, 40–50 min Desktop, 20–30 min iPhone if available).

See also: [wave4-beta-readiness.md](wave4-beta-readiness.md), [handoff-codex.md](../plans/handoff-codex.md).

---

## Pre-Flight Setup (~10 min)

- **Accounts:** Prepare two synthetic accounts — (1) Ministry Owner, (2) Personal Member.
- **Environment:** Use the approved staging/preview URL pointing at the target `main` SHA (record SHA below).
- **Modes:** Check both **Light** and **Dark** modes across each device.
- **Log defects immediately:** Submit via **in-app Help** (preferred) or a private redacted tracker — note device, OS/browser version, route, mode, steps, and screenshot (synthetic data only). **Never paste real names, emails, or PII into GitHub issues or PRs.**

| Field | Value |
| --- | --- |
| Tested commit SHA | `________________` |
| Staging / Preview URL | `________________` |
| Date / Tester | `________________` |

---

## 1. Samsung Galaxy S22 Ultra (~50–60 min)

Focus: **touch/drag, native keyboard insets, hardware Back, IME composition, dock feel, dark/light.**

| # | Test Steps | Expected Behavior | Light | Dark | Notes |
| --- | --- | --- | --- | --- | --- |
| S1 | Open `/sign-in`, sign in via OTP using native Android keyboard, switch apps briefly to read code, return. | Keyboard opens without hiding input/submit button; paste/autofill works; lands cleanly on Home. | [ ] P / [ ] F | [ ] P / [ ] F | |
| S2 | Scroll **Home**, **People**, and **Events** lists; tap bottom dock items and context `+` button rapidly. | Bottom bar glides smoothly with no layout jump, double-tap flicker, or clipped safe area above gesture bar. | [ ] P / [ ] F | [ ] P / [ ] F | |
| S3 | Open a **sheet/dialog** (e.g., task/event/filter drawer), then open a nested dialog or picker, then press **Android hardware Back** twice. | Hardware Back closes the **top layer only** on each press; never navigates away unexpectedly or leaves a frozen backdrop. | [ ] P / [ ] F | [ ] P / [ ] F | |
| S4 | Open **Writing / Blog editor** and **Newsletter editor**; type with native keyboard, autocomplete/IME, emojis, and non-ASCII characters (e.g., `ăâîșț` or accented names). | Keyboard inset pushes active field/toolbar into view; no overlapping dock; IME composition does not drop characters or jump scroll. | [ ] P / [ ] F | [ ] P / [ ] F | |
| S5 | Scroll deep into a long list, open a detail item, press **hardware Back**. | List returns to previous scroll position (scroll memory); skeleton does not flash or reset to top. | [ ] P / [ ] F | [ ] P / [ ] F | |
| S6 | Touch-drag a **Kanban card** (and reorder a newsletter block if editable on phone). | Drag responds immediately without fighting page scroll; drop target highlights clearly; state persists after reload. | [ ] P / [ ] F | [ ] P / [ ] F | |
| S7 | Open **Bible reader**, scroll down and back up. | Reading bars hide/show smoothly while scrolling without jitter or clipped text. | [ ] P / [ ] F | [ ] P / [ ] F | |
| S8 | Open **Event RSVP / Check-in** as Personal Member, submit `"going"` twice, scan/check in via QR/tap twice. Then enable **airplane mode**, queue one check-in offline, disable airplane mode, and wait for reconnect. | QR pass stays valid; retry does not show `not_found`; offline queue indicator shows pending while offline and **drains cleanly** on reconnect with zero duplicate check-in. | [ ] P / [ ] F | [ ] P / [ ] F | |
| S9 | Open **Help**, attach a screenshot, rotate phone, submit synthetic bug report. | Draft survives rotation/keyboard toggle; report saves cleanly without errors. | [ ] P / [ ] F | [ ] P / [ ] F | |

---

## 2. Samsung Galaxy Tab S9+ (~30–40 min)

Focus: **tablet layout, split pane, rotation, editors.**

| # | Test Steps | Expected Behavior | Light | Dark | Notes |
| --- | --- | --- | --- | --- | --- |
| T1 | Sign in and browse **Home**, **People**, **Projects**, **Communities** in **landscape**. | Balanced tablet spacing; no stretched single-column phone chrome or cramped desktop overflow. | [ ] P / [ ] F | [ ] P / [ ] F | |
| T2 | Open a **split pane / thread / inbox** view, select multiple items in sequence. | Master list and detail pane update independently without losing scroll position or duplicating headers. | [ ] P / [ ] F | [ ] P / [ ] F | |
| T3 | **Rotate** Tab S9+ from landscape → portrait → landscape while viewing a form, modal, and editor. | Layout reflows cleanly; no clipped drawers, stuck overlays, or lost unsaved edits. | [ ] P / [ ] F | [ ] P / [ ] F | |
| T4 | Edit content in **Writing / Blog** and **Newsletter** editors with touch + on-screen keyboard (or attached keyboard if used). | Toolbars remain reachable; canvas scrolling and block selection work cleanly; save succeeds. | [ ] P / [ ] F | [ ] P / [ ] F | |
| T5 | View **Reports** and **Giving / Money** tables in both orientations. | Currency totals stay separated; cards and tables fit without horizontal cut-off. | [ ] P / [ ] F | [ ] P / [ ] F | |

---

## 3. Desktop Browser (~40–50 min)

Focus: **wide layout, keyboard navigation, newsletter/writing editors, reports, Kanban drag.**

| # | Test Steps | Expected Behavior | Light | Dark | Notes |
| --- | --- | --- | --- | --- | --- |
| D1 | Check **Home**, **People**, **Projects**, **Events**, **Communities**, **Services**, **Discover** at wide viewport (1440px+ and 1280px). | No horizontal overflow; sidebar/top bar crisp; icons and plain buttons aligned cleanly in Light & Dark. | [ ] P / [ ] F | [ ] P / [ ] F | |
| D2 | **Keyboard navigation:** Tab through header, sidebar, a form, and a dialog/sheet; press `Escape` to close; check focus rings. | Visible focus indicators; focus stays trapped inside open dialog; `Escape` closes top layer and restores focus. | [ ] P / [ ] F | [ ] P / [ ] F | |
| D3 | **Newsletter editor:** Add/reorder/edit blocks, type content, preview analytics overview & campaign list, save and reload. | Smooth reordering, no layout shift or console errors; analytics overview loads without hanging; draft persists. | [ ] P / [ ] F | [ ] P / [ ] F | |
| D4 | **Writing / Blog editor:** Create/edit article blocks, upload a valid image, save draft, reopen. | Image upload succeeds; blocks preserve order and content; no stale list after returning. | [ ] P / [ ] F | [ ] P / [ ] F | |
| D5 | **Reports & Stat Cards:** Open CRM/campaign/giving reports; inspect animations and currency-separated totals. | Stat cards animate smoothly (respecting `prefers-reduced-motion` if enabled); numbers match synthetic ledger; PDF receipt renders Unicode characters cleanly. | [ ] P / [ ] F | [ ] P / [ ] F | |
| D6 | **Kanban drag:** Drag cards across columns and reorder within a column; reload page. | Smooth drag/drop transition, clear placeholder, updated order persists after reload. | [ ] P / [ ] F | [ ] P / [ ] F | |
| D7 | **Gated features check:** Inspect Settings, Payments, Social, Files/"Look inside", and Ministry Erasure. | All gated integrations remain OFF and clearly unavailable. | [ ] P / [ ] F | [ ] P / [ ] F | |
| D8 | **Invite-only signup gate (`HARVEST_SIGNUP_BY_INVITATION`):** Attempt `/sign-in` with an unlisted synthetic email (when gate is enabled for beta dry run), then with an allowlisted/invited synthetic email. | Unlisted address is blocked from creating an account; allowlisted/invited address (and existing accounts) proceed cleanly. | [ ] P / [ ] F | [ ] P / [ ] F | |

---

## 4. Physical iPhone (if available, ~20–30 min)

Focus: **Safari viewport, safe areas, bottom bar, OTP sign-in.**

| # | Test Steps | Expected Behavior | Light | Dark | Notes |
| --- | --- | --- | --- | --- | --- |
| I1 | Open `/sign-in` in **Safari** (real device) and complete **OTP sign-in** (including switching to Mail/Messages and back). | Safari auto-zoom does not trigger on inputs; OTP paste/autofill works; session persists on return. | [ ] P / [ ] F | [ ] P / [ ] F | |
| I2 | Scroll Home, People, and a long Events list as Safari address bar collapses and expands. | Dynamic viewport (`dvh`) fits cleanly; **no clipped content** behind notch/Dynamic Island or bottom home indicator. | [ ] P / [ ] F | [ ] P / [ ] F | |
| I3 | Tap through **bottom bar** tabs, context `+` menu, and open/close a drawer/sheet. | Touch targets feel comfortable (≥44 px); bottom bar stays pinned cleanly with safe-area padding; no bounce glitches. | [ ] P / [ ] F | [ ] P / [ ] F | |
| I4 | Open a **Writing/Newsletter** field or **Help** form and type with iOS keyboard. | Viewport resizes cleanly; focused field stays visible above keyboard; submit button reachable. | [ ] P / [ ] F | [ ] P / [ ] F | |

*(If no physical iPhone was tested during this run, record `N/A — physical iPhone not available` and do **not** mark passed.)*

---

## Sign-Off Summary

- [ ] **Samsung Galaxy S22 Ultra:** All tests run on physical device — Pass / Fail noted above.
- [ ] **Samsung Galaxy Tab S9+:** All tests run on physical device — Pass / Fail noted above.
- [ ] **Desktop Browser:** All tests run on desktop — Pass / Fail noted above.
- [ ] **Physical iPhone:** `[ ] Completed` / `[ ] Not available (still open)`

| Result | Founder Name / Signature | Date |
| --- | --- | --- |
| `[ ] ACCEPT (internal)` / `[ ] FIXES NEEDED` | `________________` | `________________` |
