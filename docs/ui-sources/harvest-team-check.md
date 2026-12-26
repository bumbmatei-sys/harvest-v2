# Harvest team: second check, join

Drawing: `docs/design/reference/harvest-team/team.html` (`setup`, `lock`, `dlock`), approved by the founder on 25 December 2026.

`src/components/platform/second-check-screen.tsx` and `team-join-screen.tsx` compose existing pieces only: `Button`, `Input`, `Label` from `src/components/ui`, `Illustration` and `HarvestLogo`. No kit code was copied.

Differences from the drawing:
- The pictures are the drawing's: `ministryLock` (the same drawing, already in the app) at setup and the new `teamCheck` (`art/team-check.tsx`) at the check and join.
- The passkey button says "Use a passkey": what the device offers isn't known.
- Added, because the decision asks for them and they aren't drawn: "Use an authenticator app" at setup, the code and recovery code entry, the ten recovery codes, the fresh sign-in step and the join screen.
- With one method there is one button; "Use a code instead" shows when both a passkey and an app are set up.

## Frame (part 2)

The staff pages stand beside the shared staff side menu (`staff-shell`, package 14): Ways to give, Reading plans, Directory reports and First week totals joined it, and `/platform` opens its first page. Empty lists use the app's empty pictures. The setup screen shows a QR code on a computer (`qrcode`, already a dependency).
