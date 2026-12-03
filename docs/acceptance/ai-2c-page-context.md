# AI-2c page context references

The future shared assistant may accept one page-context selection on the current message. Absence or an explicit opt-out excludes context for that turn. Each opt-in supplies a resource kind, record ID and ministry ID. Supported kinds are a live CRM person and the current person's own active CRM task. Request fields such as page text, titles, roles and URLs are outside the strict selection contract.

A trusted message entry point must supply the verified actor and the message's active ministry. The resolver compares the reference ministry to that scope and checks current membership and record access using the existing domain services. A failed validation, stale reference, foreign record or access denial produces the same unavailable result. Changing ministries requires a new selection scoped to the new ministry. The resolver holds no session or conversation state.

The result contains only a canonical structured reference from the authorized lookup. A future caller that enriches this reference must reauthorize it and use a separately reviewed model-safe projection. This foundation has no route, UI, persistence or model integration. It is compatible with PR 363's proposed shared conversation direction and has no dependency on PR 364, PR 365 or the model-safe CRM profile.
