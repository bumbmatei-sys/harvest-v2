# M20 personal community invites

Member links are off for every community until a community owner or admin switches them on. Once on, eligible members can copy their own shareable link and replace it. Switching them off revokes current member links. The existing email-bound invitations remain a separate admission path.

A member link is a referral, never an admission path of its own (`docs/prd/harvest-communities.md`, allowed paths). A hidden community stays not found, on the public page and when joining. An open community lets the invitee join; a community that requires approval turns the link into an application; a community that is neither open nor accepting applications refuses it. The join handler also rechecks the inviter, rules and questions versions, the adult confirmation, price and ban state.

Links derive from the server signing key. If the key changes, the next "get" sees that the stored hash no longer matches and issues a new link instead of handing out a dead one. Getting a link only shares the community row lock; replacing a link and changing the setting take the update lock.

Direct joins count once per invitee and are audited as `community.member_invite_join`; applications through a link are audited as `community.member_invite_apply`. Both record the inviter in the audit metadata. Applications count after approval. When the inviter leaves, is banned or is removed, their link and referrals are removed. Accounts and memberships erase their associated link and referral records. The personal export shows link activity, referrals received, and referrals sent that became members, without credentials or the other person's identity.

Coverage: default off, plain-member inviter, signing key change, invite-only and hidden communities, rules and questions version changes, the adult flag, a removed member coming back, an application through a link, inviter leaving, banned or removed, and the export section contents.
