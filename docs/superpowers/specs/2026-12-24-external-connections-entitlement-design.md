# Shared external connections: what counts, how it is held, how it is measured

**Status:** design for review, 24 December 2026. No code yet. Decision: [plans and providers](../../decisions/2026-12-24-pricing-and-provider-strategy.md). Limits: Free 0, Starter 2, Pro 4, Max 8, plus $8 a month for each extra one.

## 1. What the provider bills

One active connected account is one unit, billed per day (UTC) from the day it connects until the day after it is disconnected:

- one Instagram account, one Facebook Page, one YouTube channel: one each. A Page and its Instagram account are **two**;
- an ad account: one more. A Page, its Instagram account and the ad account behind them are **three**;
- a Google or Microsoft account: **one**, whichever of mail, calendar and files it grants;
- a blog or shop connection: one (the documentation says every active connection counts; confirm for blogs);
- texts and calls on a phone number: none; a WhatsApp number: one plus its own fee.

Our count must equal this, no more and no less.

## 2. What is wrong today

1. **One Google account becomes three units.** `startConnect` in `src/server/office-provider/zernio-adapter.ts` opens a new provider profile for every new `office_connections` row, and there is one row per kind (mail, calendar, files). The same Google account under three profiles is three accounts. The unique index on `(provider, external_account_ref)` even forbids one account for two kinds.
2. **Switched off is not disconnected.** `social_connections.status = 'disabled'` leaves the account connected and billed, but `ministry_plan_count('socialAccounts')` counts only `active`. Turning one off and adding another passes the limit.
3. Blogs are left out of the count on purpose, Office is only an on or off feature, and ad accounts are not counted at all.
4. The three areas each check their own rule, so no lock covers them together.
5. **Turning on again checks nothing.** `setConnectionEnabled` (`src/server/social/service.ts`) sets `active` without `checkCapacity`: turn A off, add B, turn A on, and a limit of one holds two.
6. **Leaving a ministry forgets a mailbox without disconnecting it.** `office_connections` rows go by cascade with the membership (`office_connection_member_fk`), and nothing asks the provider. Harvest's record is gone while the access to the person's mailbox stays alive and billed. **This is a privacy fault first; it is fixed before Office goes live, whatever happens to pricing.**
7. **Harvest cannot disconnect a social or blog account at the provider.** The social port has no such call; "revoked" only comes in by webhook.

## 3. Design

**One register.** New table `external_connections`: ministry, id, provider, provider account reference, `family` (`social`, `office`, `blog`, `ads`, `other`), platform, owner person (Office only), state (`connecting`, `connected`, `paused`, `release_pending`, `released`), the times of each, the date by which the owner must choose, who. One live row per provider account across all of Harvest. `social_connections`, `office_connections`, `blog_external_destinations` and `ads_accounts` point to it; their own rules and privacy do not change.

- **Count** = rows in `connecting` (while the attempt is valid), `connected`, `paused` or `release_pending`: all of these are billed. A unit is free only once the provider confirms the disconnect.
- **Reserve first.** Starting a connection takes the ministry lock, counts, and writes a `connecting` row with an expiry. The last place cannot be taken twice. A cancelled or expired attempt frees it.
- **A late finish.** Someone can still finish at the provider after the attempt expired. The finish takes the same lock: if there is a free place it becomes `connected`; if not, or if the attempt was cancelled, it becomes `release_pending`, is disconnected, and the person is told why. A daily check finds accounts that finished without ever coming back.
- **The same account again.** Reconnecting an account, or using it for a second purpose, takes no second place. How we know it is the same account: one fixed provider profile per ministry, person (Office) and platform, and a keyed hash of the network's own account id, or of the address for a mailbox, on the register row. The provider's account reference alone is not enough, because the same Google account under another profile gets another reference.
  - Same reference as our own live row: free the place and refresh that row.
  - Same account, other reference: keep the live row; the new one goes to `release_pending`, because it is billed too.
  - Held by another ministry or person: refused without saying who. The new account is released only under the next rule.
- **Never cut off someone else.** Disconnecting works by account reference. A surplus account is disconnected only when no live register row in all of Harvest holds that reference, checked under a lock on the reference. Otherwise nothing is called and staff are alerted.
- **Turning on again** goes through the same lock and count.
- **One lock.** Changing the plan, a grant or a bought connection takes the same ministry lock as connecting. Today `changeMinistryPlan` and `checkCapacity` use different ones.
- **Leaving, being removed, closing a ministry:** the register row outlives the membership. It becomes `release_pending` in the same transaction, use stops at once, and a job disconnects and retries until the provider confirms. An attempt that is still open is marked ended: whatever finishes after that is always released, also when there is a free place. **Losing the Office right while staying a member** (another role or area) is the same as leaving for that person's Office account.
- **Independent of the plan switch.** The lock, the same-account rule and the release work when plan limits are off; only the refusal at the limit depends on the switch. Today `checkCapacity` returns before it takes its lock.
- **Meter** `externalConnections` replaces `socialAccounts` in the catalog and in `ministry_plan_count`. The gates `officeIntegrations` and `externalBlogs` stay as features (Free has none).
- **Limit** = plan + bought connections.

**One Office account, several uses.** One person's Google or Microsoft account in one ministry has one provider profile and one account. Adding the calendar to a connected mailbox asks for the extra permission on the same account and is free. The provider only ever adds permissions: turning off the calendar stops Harvest using it, and the text must say that removing Google's permission needs a full disconnect. The last use that is turned off disconnects the account.

**Personal stays personal.** An administrator sees "Office account of [name]: 1 connection", never the address, folders or content. An owner can free the place (it disconnects that person's account and tells them), but cannot open it.

**When the limit shrinks** (cheaper plan, extra connection ends): nothing is disconnected by itself on that day. The owner picks which connections to keep within 14 days. After it, the newest connections above the limit become `paused`: they still count and are still billed, but there is no publishing, no sync, posts that were planned wait and say so. After another 30 days a paused connection becomes `release_pending` and is disconnected at the provider, with a message a week before. Content in Harvest stays.

**X** is a connection like others, plus X's own price per post. It stays off at launch (PRD section 12).

## 4. Without a monthly Office limit, still under control

Request counting is not billed, but the provider allows a fixed number of requests a minute for **all of Harvest together**: 600 a minute up to 1,000 connected accounts. Each Google mailbox also has its own budget at Google, and reading mail is a live call. A few hundred open mailboxes that refresh every minute would use it up for everyone. So:

- new mail, calendar and file changes come by webhook; no timer refreshes a list that is not on screen;
- a visible list refreshes on open, on pull and after a webhook, at most once a minute;
- one shared budget with a fair share per ministry and a part kept for sending and publishing; on "too many requests" wait as told, never retry in a loop;
- **mail content is still not stored** (standing rule). Only references and unread state may be kept. If that makes lists too slow, a short-lived cache is a privacy decision for the founder, not a builder's choice;
- sent mail counts as outbound messages. Harvest stays under the provider's daily limit per mailbox and refuses mass mail there: that is what newsletters are for.

## 5. Other provider facts to build on

- Harvest uses version 1 of the provider's interface. From **7 March 2027 it gets no fixes any more**, security included; it keeps working. Move to version 2 before real use, not after.
- The first 100 accounts are always billed. Above that an account that is unused for a while can be parked for free; worth using later for paused connections.
- A daily check compares our register with the provider's list and its cost per profile. It releases by itself only an account under a profile that belongs to one of our own ended attempts. Every other difference raises an alarm for staff and disconnects nothing.

## 6. Moving over

Expand, then switch, then remove. (1) Add the register and fill it from existing rows; synthetic data only exists today. (2) Write both, compare counts. (3) Switch the meter. (4) Remove `socialAccounts` from the catalog and the old branch in the counter. No existing row is deleted; a ministry over its new limit keeps what it has and cannot add.

## 7. Accepted when

- Starter: Instagram + Gmail works; a third is refused with the usage and the choices. Mail + calendar + files of one Google account count 1, of two people 2.
- Page + Instagram + ad account count 3, and the screen says so **before** connecting.
- 20 connection attempts at once in a ministry with one free place give one.
- Turning one off, adding another and turning the first on again is refused at the limit. A late finish above the limit is disconnected. A plan change and a connection at the same moment never end above the limit unnoticed.
- The same Google account finished twice under two references leaves one account. A refused finish never disconnects another ministry's live account (test with the same reference in both).
- A member who leaves, is removed or loses the Office right, also with an attempt still open, has no live connection at the provider afterwards, also when the first try fails.
- Turning off does not free a place; a confirmed disconnect does; a failed one keeps `release_pending` and retries.
- No member, administrator or other ministry can read whose mailbox it is beyond the person's name.
- Our count equals the fake provider's bill in a random test of connects, reconnects, expiries and disconnects.
- Database row rules, upgrade from the previous migration, phone and computer screens.
