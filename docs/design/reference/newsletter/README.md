# Newsletter editor

Approved by the founder on 23 December 2026. Build it 1:1 on phone and computer with the shared builder shell in `src/components/builder/`. Synthetic data only.

- `newsletter-light.html`, `newsletter-dark.html`: phone (editor, Add, Send, "The event changed").
- `newsletter-desktop-light.html`, `newsletter-desktop-dark.html`: computer, 1440 wide.

Rules
- One screen, no steps. The email itself is edited in place; tapping a part shows one small toolbar (bold, italic, link, text, delete).
- Phone: Back, "Newsletter" with "Saved", and the ••• menu. Docked at the bottom: Add and the blue Next.
- Add: Text, Picture, Button, Event, Article, More, and Design.
- Send: who gets it, when, see it as a reader, send me a test, then one blue button that names the number of people.
- "The event changed" is a soft notice. "See changes" shows old next to new for the parts that differ, with "Use the new text" and "Keep my draft".
- Computer: settings, Add and Design on the left (520px), the email (600px) on the right with a computer or phone view.
- Typing is saved as you go and is never lost, also while a save is running. Undo is available after deleting a part.
- Nothing about consent, audience rules or the unsubscribe link changes. Real sending stays off behind the existing switch.
