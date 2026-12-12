# Personal learning and files

Learning returns the next published, unfinished lesson's title and duration in minutes. Lessons without an entered duration return null. The existing author API accepts a duration from 1 to 1,440 minutes and preserves it when older clients omit the field.

Library resources use one database request and include the stored media type and byte length for course and product files. Purchased files use an inline, same-origin stream. The stream rechecks access and file readiness on every request. The existing link route returns the stream address for existing clients.

Synthetic coverage checks published lesson metadata, resource order, account and ministry isolation, entitlement revocation, response headers, and signed-out access.
