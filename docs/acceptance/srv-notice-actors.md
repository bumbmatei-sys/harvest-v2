# Notification actors

The existing community notification GET returns `actorUserId`, `actorName`, `actorPhotoUrl` and `actorUnavailable` for notices and announcements. The personal Home and Notifications server reads inherit the same fields. Actor identity uses the community profile's visibility and membership rules. A viewer's block applies immediately. An unavailable actor has null identity fields and the screen can use its community icon.

Community member profiles currently show initials, so `actorPhotoUrl` is null. The account-level image stays outside the community projection. Existing notification access, delivery preferences and private-message filtering continue to apply.

Migration 0240 updates the list definer and adds a helper callable only by the migration owner. It adds no stored fields or tables. The community notifications GET is already in the launch role matrix.
