/** The quick-create forms the phone Create sheet opens in place (navigation reference, `form()`): each is a real form over an existing service, not a link to a list page. */
/** `myNote`, `prayer` and `myReminder` are the personal app's own (no ministry: `tenantId` is empty for them). */
export const quickKinds = ["gift", "followUp", "reminder", "invite", "note", "qr", "message", "task", "event", "community", "course", "fundraiser", "person", "expense", "project", "document", "myNote", "prayer", "myReminder"] as const;
export type QuickKind = typeof quickKinds[number];
/** What a Create row asks the quick-create host to open. */
export type QuickCreate = { kind: QuickKind; tenantId: string; /** Note: whether the viewer may save a CRM note on a person (notes:write), which gates the person picker. */ canLinkPerson?: boolean; /** Event: whether the viewer may link it to a project (campaigns:write). */ canLinkProject?: boolean; /** New message: the communities where a private message can start (`messageCommunities`). */ communities?: readonly { slug: string; name: string }[] };
