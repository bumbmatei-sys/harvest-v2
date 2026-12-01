# AI-3a model-facing CRM reads

The server-only `model-safe-crm.ts` profile accepts five strict CRM-08 inputs and returns explicit allow-listed objects. It keeps existing CRM-08 callers and their input and output contracts intact. It uses existing permission-checked domain services and routes no calls to a model.

- People return a typed record reference, a display name when it passes the label policy, and at most one primary Organization reference.
- Organizations return a typed record reference and a display name when permitted. The profile does not expose linked people through Organization reads, including for viewers who lack People access.
- Tasks return a typed record reference, status, priority and due time. Assignment always comes from the authenticated actor. Titles, bodies, linked records and assignee details stay out of the result.
- Searches match display names only. Contact identifiers, Organization domains and related Organization names do not affect counts or which People match.
- A name the label policy hides has no effect on search results, counts, pages or order: the search reads at most 500 name matches in list order, removes hidden names, then counts and pages in memory. More than 500 raw matches returns a neutral "use a more specific search" error instead of a partial result. That cap counts hidden rows too, so the error is the one remaining signal: a hidden name can only tip a search that already has about 500 matches in total, hidden ones included. Apply the display policy in SQL if that ever matters. Callers must also apply the assistant's owner/admin gate before using this profile.
- `describeModelSafeCrmTools` is the model-facing registry. Its descriptions, input schemas and permission filter match `readModelSafeCrm`, which is the only dispatcher. The legacy CRM-08 `describeCrmTools`/`executeCrmTool` keep their existing callers and must not be offered to a model.

The record reference is canonical within the authorized ministry and consists of the resource kind and record ID. A later trusted caller can resolve it to the existing Harvest record using the active ministry. If an absolute address is needed, use `src/lib/site-address.ts`. Recheck access on dereference. The profile carries no route, origin or authorization token.

Display names remain untrusted. The profile omits names containing characters outside its conservative label policy or seven or more numeric digits. The policy reduces accidental disclosure of pasted contact identifiers and does not establish that a name is safe to follow as an instruction. Integration must treat all fields as data and receive separate approval before sending real CRM fields to a model.

PR 363 is the proposed shared assistant direction. The profile can be registered by that assistant when reviewed. It has no dependency on PR 364 or PR 365.
