# Empty-screen drawings

No kit item and no kit code. Eighteen drawings drawn in code (nine first; then reading plans, live, points, ads, automatic messages, newsletter statistics, check-in, community products and waiting) in `src/components/illustration` (the founder's illustration exception), theme `--pic-*` tokens only, shown through the shared `EmptyState`.

## Small fixes in the same change

No new visual pieces and no new kit items: only shared pieces already in use.

- Social accounts on the phone uses the shared phone header (`BuilderHeader`), as Waiting does.
- Report "•••" lines up with the card's content edge; "Download answers" is round.
- A follow-up row's second line wraps on the phone instead of being cut; a member without an account shows the same initials in the feed and in the opened post; a cancelled registration says the ministry under the reason.
- Settings: the value chosen last is stored also when the page is left at once, and a switch is never turned off while it saves (People features, Bible plan reminder).
- Under a drawing the phone's buttons are round, stacked and full width (44px), set once in `EmptyState`. Ads with no account has one header row (`BuilderHeader`) and one main button; lead forms offers no "New lead form" until an account exists.
- Newsletter analytics before the first send shows only the drawing and "New newsletter"; with figures no card stands alone and "Not counted" is small.
