# Ads come after launch

Founder decision, 25 December 2026: ads are not part of the first launch and are hidden everywhere.

## What is hidden
- One switch, `adsVisible` in `src/lib/navigation.ts`, set to `false`: no menu entry, no "New ad" in Create, nothing in app search, and every `/workspaces/<id>/social/ads...` address goes to the Planner.
- Plans show "Managed ads: Coming soon" on the paid plans. The included 10, 25 and 50 managed ads a month stay as decided; no usage counter is shown. Prices do not change.
- An "Ad lead" source shows in reports and filters only where a ministry already has one.

Nothing is deleted: code, tables, server routes and their switches (all off) stay. On the browser-test server only, a cookie shows the screens so their specs keep running.

## What it takes to bring ads back
1. The drawn "New ad" and "New rule" screens (`docs/design/reference/ministry-tools/ad-project-*.html`).
2. Approval by Meta.
3. Ministries connecting their own ad accounts.
4. The permission rules for making audiences from People.

Then set `adsVisible` to `true` in one change.
